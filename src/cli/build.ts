import fs from "node:fs";
import path from "node:path";
import { readTemplate, renderPage, templatePath } from "./page.ts";
import { parseFrontmatter } from "../runtime/frontmatter.ts";
import { runtimePath } from "./paths.ts";
import { collectImports, findImports, type ImportEntry } from "./imports.ts";

export type BuildOpts = {
  file: string;
  outDir: string;
  theme?: string;
  transitions?: boolean;
};

function isLocal(url: string): boolean {
  return url !== "" && !/^([a-z][\w+.-]*:|\/\/|#)/i.test(url);
}

/** Split markdown into text and fenced-code parts so code samples stay untouched. */
function splitFences(md: string): { text: string; code: boolean }[] {
  const parts: { text: string; code: boolean }[] = [];
  let buf: string[] = [];
  let fence: string | null = null;
  const flush = (code: boolean) => {
    if (buf.length > 0) {
      parts.push({ text: buf.join(""), code });
      buf = [];
    }
  };
  for (const line of md.split(/(?<=\n)/)) {
    const f = line.replace(/\r?\n$/, "").match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence === null && f) {
      flush(false);
      fence = f[1];
      buf.push(line);
    } else if (
      fence !== null &&
      f &&
      f[1][0] === fence[0] &&
      f[1].length >= fence.length &&
      f[2].trim() === ""
    ) {
      buf.push(line);
      flush(true);
      fence = null;
    } else {
      buf.push(line);
    }
  }
  flush(fence !== null);
  return parts;
}

const MD_IMAGE = /(!\[[^\]]*\]\(\s*)(?:<([^>\n]+)>|([^)\s]+))((?:\s+(?:"[^"]*"|'[^']*'))?\s*\))/g;
// Tags whose URL attributes point at files the page loads. `<a href>` is left
// alone: it links to a page rather than loading a file.
const HTML_TAG = /<(?:img|video|audio|source|track|script|iframe|embed|object|link)\b[^>]*>/gi;
const HTML_ATTR = /(\s(?:src|poster|href|data)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const SRC_ATTR = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const MODULE_TYPE = /\stype\s*=\s*(?:"module"|'module'|module(?=\s|$))/i;

/** Local `<script src>` URLs and inline module code in HTML, outside comments. */
export function findScripts(html: string): { srcs: string[]; inline: string[] } {
  const srcs: string[] = [];
  const inline: string[] = [];
  const parts = html.split(/(<!--[\s\S]*?(?:-->|$))/);
  for (let i = 0; i < parts.length; i += 2) {
    for (const m of parts[i].matchAll(SCRIPT_TAG)) {
      const src = m[1].match(SRC_ATTR);
      if (src) {
        const url = src[1] ?? src[2] ?? src[3];
        if (isLocal(url)) {
          srcs.push(url);
        }
      } else if (MODULE_TYPE.test(m[1])) {
        inline.push(m[2]);
      }
    }
  }
  return { srcs, inline };
}

function rewriteTag(tag: string, swap: (url: string) => string): string {
  return tag.replace(HTML_ATTR, (_, pre: string, dq?: string, sq?: string, bare?: string) => {
    if (dq !== undefined) {
      return `${pre}"${swap(dq)}"`;
    }
    if (sq !== undefined) {
      return `${pre}'${swap(sq)}'`;
    }
    return pre + swap(bare ?? "");
  });
}

/** Call `fn` on every local URL an HTML page loads (outside comments), and replace it with the result. */
export function rewriteHtmlUrls(html: string, fn: (url: string) => string): string {
  const swap = (url: string) => (isLocal(url) ? fn(url) : url);
  return html
    .split(/(<!--[\s\S]*?(?:-->|$))/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(HTML_TAG, (tag) => rewriteTag(tag, swap))))
    .join("");
}

/** Call `fn` on every local media URL outside code fences and replace it with the result. */
export function rewriteMedia(md: string, fn: (url: string) => string): string {
  const swap = (url: string) => (isLocal(url) ? fn(url) : url);
  return splitFences(md)
    .map(({ text, code }) =>
      code
        ? text
        : text
            .replace(MD_IMAGE, (_, pre: string, angle?: string, bare?: string, post?: string) =>
              angle !== undefined ? `${pre}<${swap(angle)}>${post}` : pre + swap(bare ?? "") + post,
            )
            .replace(HTML_TAG, (tag) => rewriteTag(tag, swap)),
    )
    .join("");
}

/** Replace `key: VALUE` and `- VALUE` lines in the frontmatter block. */
export function rewriteFrontmatterValue(md: string, from: string, to: string): string {
  const m = md.match(/^\s*---[ \t]*\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) {
    return md;
  }
  const fm = m[0].replace(
    /^([ \t]*(?:[\w-]+[ \t]*:|-)[ \t]*["']?)(.*?)(["']?[ \t]*)$/gm,
    (line, pre: string, v: string, post: string) => (v === from ? pre + to + post : line),
  );
  return fm + md.slice(m[0].length);
}

function toFsPath(baseDir: string, url: string): string {
  const clean = url.replace(/[?#].*$/, "");
  let decoded = clean;
  try {
    decoded = decodeURI(clean);
  } catch {}
  return decoded.startsWith("/") ? path.join(baseDir, decoded) : path.resolve(baseDir, decoded);
}

function isInside(baseDir: string, src: string): boolean {
  const rel = path.relative(baseDir, src);
  return !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Warn when a file copied to assets/ has relative imports: they will not resolve from there. */
async function warnAssetImports(file: string, hint: string): Promise<void> {
  let specs: string[];
  try {
    const found = await findImports(await fs.promises.readFile(file, "utf8"));
    specs = found.map((f) => f.spec).filter((s) => s.startsWith("."));
  } catch {
    return;
  }
  if (specs.length > 0) {
    const list = specs.map((s) => `'${s}'`).join(", ");
    console.warn(
      `warning: '${path.relative(process.cwd(), file)}' is copied to assets/, so its relative imports (${list}) will not resolve; ${hint}`,
    );
  }
}

export async function build(opts: BuildOpts): Promise<void> {
  const mdPath = path.resolve(opts.file);
  const baseDir = path.dirname(mdPath);
  const outDir = path.resolve(opts.outDir);
  const assetsDir = path.join(outDir, "assets");
  let md = await fs.promises.readFile(mdPath, "utf8");
  const srcMd = md;

  await fs.promises.mkdir(outDir, { recursive: true });

  // source path -> new URL
  const copied = new Map<string, string>();
  const usedNames = new Set<string>();
  const missing = new Set<string>();

  function assetName(src: string): string {
    const ext = path.extname(src);
    const stem = path.basename(src, ext);
    let name = stem + ext;
    for (let i = 1; usedNames.has(name); i++) {
      name = `${stem}-${i}${ext}`;
    }
    if (name !== stem + ext) {
      console.warn(`warning: file name collision for '${stem + ext}', saved as '${name}'`);
    }
    usedNames.add(name);
    return name;
  }

  md = rewriteMedia(md, (url) => {
    const src = toFsPath(baseDir, url);
    const done = copied.get(src);
    if (done) {
      return done;
    }
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) {
      if (!missing.has(src)) {
        missing.add(src);
        console.warn(`warning: missing file '${path.relative(process.cwd(), src)}'`);
      }
      return url;
    }
    const name = assetName(src);
    fs.mkdirSync(assetsDir, { recursive: true });
    fs.copyFileSync(src, path.join(assetsDir, name));
    const next = `./assets/${name}`;
    copied.set(src, next);
    return next;
  });

  const { meta } = parseFrontmatter(md);
  // Frontmatter and template files: keep the relative path when inside the
  // md's folder, so url() in css and relative imports still work. Otherwise
  // copy to assets/. Returns the new URL.
  const keptFiles = new Map<string, string>();
  async function copySamePath(src: string): Promise<void> {
    const dest = path.join(outDir, path.relative(baseDir, src));
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await fs.promises.copyFile(src, dest);
  }
  async function copyKeepingPath(value: string): Promise<string> {
    const src = toFsPath(baseDir, value);
    const done = keptFiles.get(src);
    if (done !== undefined) {
      return done;
    }
    let next = value;
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) {
      console.warn(`warning: missing file '${path.relative(process.cwd(), src)}'`);
    } else if (isInside(baseDir, src)) {
      await copySamePath(src);
    } else {
      const name = assetName(src);
      await fs.promises.mkdir(assetsDir, { recursive: true });
      await fs.promises.copyFile(src, path.join(assetsDir, name));
      next = `./assets/${name}`;
    }
    keptFiles.set(src, next);
    return next;
  }

  // Frontmatter files (css, image, scripts).
  const fmFiles = [meta.css, meta.image, ...meta.scripts].filter((v): v is string => !!v && isLocal(v));
  for (const value of new Set(fmFiles)) {
    const next = await copyKeepingPath(value);
    if (next !== value) {
      md = rewriteFrontmatterValue(md, value, next);
    }
  }

  // Scripts to follow imports from. Those that went to assets/ only get a
  // warning: their relative imports will not resolve from there.
  const entries: ImportEntry[] = [];
  const inAssets: { file: string; hint: string }[] = [];
  const moveHint = "move it into the md's folder";
  const slideHint = "list it under `script:` in the frontmatter instead, from inside the md's folder";
  for (const value of new Set(meta.scripts.filter(isLocal))) {
    const src = toFsPath(baseDir, value);
    if (isInside(baseDir, src)) {
      entries.push({ file: src });
    } else {
      inAssets.push({ file: src, hint: moveHint });
    }
  }
  for (const { text, code } of splitFences(srcMd)) {
    if (code) {
      continue;
    }
    const { srcs, inline } = findScripts(text);
    for (const js of inline) {
      entries.push({ code: js, dir: baseDir, from: mdPath });
    }
    for (const url of srcs) {
      const src = toFsPath(baseDir, url);
      if (copied.has(src)) {
        inAssets.push({ file: src, hint: slideHint });
      }
    }
  }

  // Files the template loads. Its URLs resolve against the page, i.e. the md's folder.
  const tplFile = templatePath(mdPath, meta.template);
  let template: string | undefined;
  if (tplFile) {
    const urls: string[] = [];
    const raw = await readTemplate(tplFile);
    const { srcs, inline } = findScripts(raw);
    for (const code of inline) {
      entries.push({ code, dir: baseDir, from: tplFile });
    }
    for (const url of srcs) {
      const src = toFsPath(baseDir, url);
      if (isInside(baseDir, src)) {
        entries.push({ file: src });
      } else if (fs.existsSync(src)) {
        inAssets.push({ file: src, hint: moveHint });
      }
    }
    rewriteHtmlUrls(raw, (url) => (urls.push(url), url));
    const moved = new Map<string, string>();
    for (const url of urls) {
      moved.set(url, await copyKeepingPath(url));
    }
    template = rewriteHtmlUrls(raw, (url) => moved.get(url) ?? url);
  }

  // Files the scripts import. Those inside the md's folder keep their path,
  // so relative imports resolve as in the dev server.
  const { files, warnings } = await collectImports(entries, baseDir);
  for (const w of warnings) {
    console.warn(`warning: ${w}`);
  }
  let imported = 0;
  for (const src of files) {
    if (!keptFiles.has(src)) {
      await copySamePath(src);
      imported++;
    }
  }
  for (const { file, hint } of new Map(inAssets.map((a) => [a.file, a])).values()) {
    await warnAssetImports(file, hint);
  }

  await fs.promises.writeFile(
    path.join(outDir, "index.html"),
    await renderPage(mdPath, md, { theme: opts.theme, transitions: opts.transitions, template }),
  );
  await fs.promises.copyFile(runtimePath(), path.join(outDir, "glide.js"));

  const relOut = path.relative(process.cwd(), outDir);
  const rel = relOut.startsWith("..") ? outDir : relOut || ".";
  console.log(`glide: built ${path.basename(mdPath)} -> ${rel}/index.html (${copied.size} assets, ${imported} imported files)`);
}
