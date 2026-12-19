import fs from "node:fs";
import path from "node:path";
import { init, parse } from "es-module-lexer";

/**
 * A local specifier found in a script. `url` means the target may be any file
 * type (`new URL(…, import.meta.url)`, or an import with attributes or a phase,
 * like JSON or wasm), so it is parsed in turn only if it is `.js` / `.mjs`.
 */
export type FoundImport = { spec: string; kind: "import" | "url" };

/** Starts with `./`, `../` or `/` (but not `//`, a URL without a scheme). */
export function isLocalSpec(spec: string): boolean {
  return /^(\.\.?\/|\/(?!\/))/.test(spec);
}

// `new URL("x", ` right before an `import.meta` the lexer found. The lexer
// only reports `import.meta` in code, never in comments or strings, so a match
// that ends at it is code too.
const URL_BEFORE = /\bnew\s+URL\s*\(\s*(?:"([^"\\\r\n]*)"|'([^'\\\r\n]*)'|`((?:[^`\\$]|\$(?!\{))*)`)\s*,\s*$/;
const URL_AFTER = /^\s*\.\s*url\b/;
// How far back to look for `new URL(` before `import.meta`.
const URL_WINDOW = 1024;

/**
 * Local specifiers from static imports, re-exports, `import("x")` and
 * `new URL("x", import.meta.url)`, each once, in source order.
 * Throws when the lexer cannot parse the code.
 */
export async function findImports(code: string): Promise<FoundImport[]> {
  await init();
  const [imports] = parse(code);
  const found: { spec: string; kind: FoundImport["kind"]; pos: number }[] = [];
  for (const imp of imports) {
    if (imp.type === "static" || imp.type === "reexport-star") {
      if (imp.typeOnly) {
        continue;
      }
      const asset = imp.attributes !== null || imp.phase !== null;
      found.push({ spec: imp.specifier, kind: asset ? "url" : "import", pos: imp.start });
    } else if (imp.type === "dynamic") {
      if (imp.specifier !== undefined && !imp.glob && !imp.probablyTypeOnly) {
        found.push({ spec: imp.specifier, kind: "import", pos: imp.start });
      }
    } else if (URL_AFTER.test(code.slice(imp.end, imp.end + 64))) {
      const from = Math.max(0, imp.start - URL_WINDOW);
      const m = code.slice(from, imp.start).match(URL_BEFORE);
      if (m) {
        found.push({ spec: m[1] ?? m[2] ?? m[3], kind: "url", pos: from + (m.index ?? 0) });
      }
    }
  }
  found.sort((a, b) => a.pos - b.pos);

  // One entry per specifier; `import` wins so a module is always followed.
  const bySpec = new Map<string, FoundImport>();
  for (const { spec, kind } of found) {
    if (!isLocalSpec(spec)) {
      continue;
    }
    const prev = bySpec.get(spec);
    if (!prev) {
      bySpec.set(spec, { spec, kind });
    } else if (kind === "import") {
      prev.kind = "import";
    }
  }
  return [...bySpec.values()];
}

/** A script to start from: a file, or inline code resolved against `dir`. */
export type ImportEntry = { file: string } | { code: string; dir: string; from: string };

export type CollectResult = {
  /** Absolute paths of files to copy, not counting the entry files. */
  files: string[];
  warnings: string[];
};

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function readText(p: string): Promise<string> {
  return fs.promises.readFile(p, "utf8");
}

function relCwd(p: string): string {
  return path.relative(process.cwd(), p) || p;
}

/** File path for a local specifier. `/x` is the deck folder's `x`, like the dev server. */
function resolveSpec(spec: string, dir: string, baseDir: string): string {
  const clean = spec.replace(/[?#].*$/, "");
  let decoded = clean;
  try {
    decoded = decodeURI(clean);
  } catch {}
  return decoded.startsWith("/") ? path.join(baseDir, decoded) : path.resolve(dir, decoded);
}

function isInside(file: string, baseDir: string): boolean {
  const rel = path.relative(baseDir, file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Walk the imports from the entries and return the files under `baseDir`
 * (the md's folder) they lead to. Files outside it are not copied: their
 * import would need a rewrite.
 */
export async function collectImports(entries: ImportEntry[], baseDir: string): Promise<CollectResult> {
  const files: string[] = [];
  const warnings: string[] = [];
  const visited = new Set<string>();
  for (const e of entries) {
    if ("file" in e) {
      visited.add(e.file);
    }
  }

  async function walk(code: string, dir: string, label: string): Promise<void> {
    let found: FoundImport[];
    try {
      found = await findImports(code);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`cannot parse ${label} (${msg}); its imports are not copied`);
      return;
    }
    for (const { spec, kind } of found) {
      const target = resolveSpec(spec, dir, baseDir);
      if (!isInside(target, baseDir)) {
        warnings.push(`${label} imports '${spec}' from outside the md's folder; not copied`);
        continue;
      }
      if (visited.has(target)) {
        continue;
      }
      visited.add(target);
      if (!isFile(target)) {
        warnings.push(`${label} imports missing file '${spec}'`);
        continue;
      }
      files.push(target);
      if (kind === "url" && !/\.m?js$/i.test(target)) {
        continue;
      }
      await walk(await readText(target), path.dirname(target), `'${relCwd(target)}'`);
    }
  }

  const walked = new Set<string>();
  for (const e of entries) {
    if ("file" in e) {
      if (!walked.has(e.file) && isFile(e.file)) {
        walked.add(e.file);
        await walk(await readText(e.file), path.dirname(e.file), `'${relCwd(e.file)}'`);
      }
    } else {
      await walk(e.code, e.dir, `inline script in '${relCwd(e.from)}'`);
    }
  }
  return { files, warnings };
}
