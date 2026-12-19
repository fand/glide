import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveStatic } from "../src/cli/serve.ts";
import { rewriteFrontmatterValue, rewriteMedia } from "../src/cli/build.ts";
import { findChrome } from "../src/cli/pdf.ts";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("resolveStatic stays inside root", async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "glide-")));
  const root = path.join(tmp, "root");
  fs.mkdirSync(path.join(root, "img"), { recursive: true });
  fs.writeFileSync(path.join(root, "img", "a b.png"), "x");
  fs.writeFileSync(path.join(tmp, "secret.txt"), "x");
  fs.symlinkSync(path.join(tmp, "secret.txt"), path.join(root, "link.txt"));

  assert.equal(await resolveStatic(root, "/img/a%20b.png"), path.join(root, "img", "a b.png"));
  assert.equal(await resolveStatic(root, "/../secret.txt"), null);
  assert.equal(await resolveStatic(root, "/%2e%2e/secret.txt"), null);
  assert.equal(await resolveStatic(root, "/..%2fsecret.txt"), null);
  assert.equal(await resolveStatic(root, "/link.txt"), null);
  assert.equal(await resolveStatic(root, "/img"), null);
  assert.equal(await resolveStatic(root, "/%E0%A4%A"), null);
  fs.rmSync(tmp, { recursive: true });
});

test("rewriteMedia touches local media only, outside code fences", () => {
  const md = [
    '![a](img/a.png "t") ![b](https://x/b.png) ![c](<c d.png>)',
    '<img class="w" src="e.gif"/> <video poster=\'p.jpg\' src=v.mp4></video>',
    '<img src="data:image/png;base64,AAA">',
    "```md",
    "![z](z.png)",
    "```",
  ].join("\n");
  const seen: string[] = [];
  const out = rewriteMedia(md, (u) => {
    seen.push(u);
    return `NEW(${u})`;
  });
  assert.deepEqual(seen, ["img/a.png", "c d.png", "e.gif", "p.jpg", "v.mp4"]);
  assert.match(out, /!\[c\]\(<NEW\(c d\.png\)>\)/);
  assert.match(out, /!\[a\]\(NEW\(img\/a\.png\) "t"\)/);
  assert.match(out, /!\[z\]\(z\.png\)/);
  assert.match(out, /https:\/\/x\/b\.png/);
});

test("findChrome: explicit path, CHROME_PATH, then common paths", () => {
  const has = (...ps: string[]) => (p: string) => ps.includes(p);
  const mac = "/Applications/Chromium.app/Contents/MacOS/Chromium";
  assert.equal(findChrome("/x/chrome", { platform: "darwin", env: {}, exists: has("/x/chrome", mac) }), "/x/chrome");
  assert.equal(findChrome("/x/chrome", { platform: "darwin", env: {}, exists: has(mac) }), null);
  assert.equal(findChrome(undefined, { platform: "darwin", env: { CHROME_PATH: "/y" }, exists: has("/y", mac) }), "/y");
  assert.equal(findChrome(undefined, { platform: "darwin", env: {}, exists: has(mac) }), mac);
  assert.equal(
    findChrome(undefined, { platform: "linux", env: { PATH: "/a:/b" }, exists: has("/b/chromium", "/a/chromium-browser") }),
    "/b/chromium",
  );
  assert.equal(findChrome(undefined, { platform: "linux", env: { PATH: "/a" }, exists: has() }), null);
});

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const chrome = findChrome();

test("glide pdf: one page per slide", { skip: !chrome ? "Chrome not found" : !fs.existsSync(cli) ? "run pnpm build first" : false }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glide-pdf-"));
  const md = path.join(tmp, "deck.md");
  fs.writeFileSync(md, "---\nprintSize: 640x360\n---\n# One\n---\n# Two\n---\n<!-- layout: center -->\n# Three\n");
  const out = path.join(tmp, "deck.pdf");
  const r = spawnSync(process.execPath, [cli, "pdf", "-o", out, md], { encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  const pdf = fs.readFileSync(out, "latin1");
  assert.equal(pdf.match(/\/Type\s*\/Page(?!s)/g)?.length, 3);
  // 640x360 px = 480x270 pt.
  assert.match(pdf, /\/MediaBox\s*\[0 0 480 270\]/);
  fs.rmSync(tmp, { recursive: true });
});

test("rewriteFrontmatterValue only touches the frontmatter", () => {
  const md = "---\ncss: ../a.css\nscript:\n  - '../b.js'\n---\n- ../b.js\n";
  const out = rewriteFrontmatterValue(rewriteFrontmatterValue(md, "../a.css", "./assets/a.css"), "../b.js", "./assets/b.js");
  assert.equal(out, "---\ncss: ./assets/a.css\nscript:\n  - './assets/b.js'\n---\n- ../b.js\n");
});

test("glide build copies frontmatter scripts", { skip: !fs.existsSync(cli) ? "run pnpm build first" : false }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glide-build-"));
  const dir = path.join(tmp, "deck");
  fs.mkdirSync(path.join(dir, "js"), { recursive: true });
  fs.writeFileSync(path.join(dir, "js", "in.js"), "1");
  fs.writeFileSync(path.join(tmp, "out.mjs"), "2");
  const md = path.join(dir, "deck.md");
  fs.writeFileSync(md, "---\nscript:\n  - ./js/in.js\n  - ../out.mjs\n---\n# Hi\n");
  const out = path.join(tmp, "dist");
  const r = spawnSync(process.execPath, [cli, "build", "-o", out, md], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(out, "js", "in.js")));
  assert.ok(fs.existsSync(path.join(out, "assets", "out.mjs")));
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(html, /- \.\/js\/in\.js/);
  assert.match(html, /- \.\/assets\/out\.mjs/);
  fs.rmSync(tmp, { recursive: true });
});

test("glide build copies the files scripts import", { skip: !fs.existsSync(cli) ? "run pnpm build first" : false }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glide-imports-"));
  const dir = path.join(tmp, "deck");
  const files: Record<string, string> = {
    "deck/main.mjs": [
      'import "./lib/a.mjs";',
      'import "./missing.mjs";',
      'import "three";',
      'import "https://esm.sh/x";',
      'const data = new URL("./data.json", import.meta.url);',
      'export default () => import("./c.mjs");',
    ].join("\n"),
    "deck/lib/a.mjs": 'import "../shared/b.mjs";',
    "deck/shared/b.mjs": 'import "../lib/a.mjs";\nimport "../../outside.mjs";',
    "deck/c.mjs": "export const c = 1;",
    "deck/data.json": "{}",
    "deck/t.mjs": "1;",
    "deck/s.mjs": "1;",
    "deck/flat.mjs": 'import "./dep.mjs";',
    "deck/dep.mjs": "1;",
    "outside.mjs": "1;",
    "deck/page.html": [
      '<!doctype html><html><head><meta name="glide"></head>',
      '<body><script type="module">import "./t.mjs";</script><div id="glide-root"></div></body></html>',
    ].join("\n"),
  };
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(tmp, name)), { recursive: true });
    fs.writeFileSync(path.join(tmp, name), text);
  }
  const md = path.join(dir, "deck.md");
  fs.writeFileSync(
    md,
    [
      "---",
      "script: ./main.mjs",
      "template: ./page.html",
      "---",
      "# One",
      "",
      '<script type="module">import "./s.mjs";</script>',
      "",
      "---",
      '<script src="./flat.mjs"></script>',
      "",
    ].join("\n"),
  );
  const out = path.join(tmp, "dist");
  const r = spawnSync(process.execPath, [cli, "build", "-o", out, md], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  for (const name of ["main.mjs", "lib/a.mjs", "shared/b.mjs", "c.mjs", "data.json", "t.mjs", "s.mjs", "assets/flat.mjs"]) {
    assert.ok(fs.existsSync(path.join(out, name)), name);
  }
  const copied = fs.readdirSync(out, { recursive: true }).map(String);
  assert.ok(!copied.some((f) => path.basename(f) === "outside.mjs"), copied.join(", "));
  assert.ok(!copied.some((f) => path.basename(f) === "dep.mjs"), copied.join(", "));
  assert.match(r.stderr, /imports '\.\.\/\.\.\/outside\.mjs' from outside the md's folder/);
  assert.match(r.stderr, /imports missing file '\.\/missing\.mjs'/);
  assert.match(r.stderr, /flat\.mjs' is copied to assets\/, so its relative imports \('\.\/dep\.mjs'\) will not resolve/);
  assert.match(r.stdout.trim().split("\n").at(-1) ?? "", /6 imported files/);
  fs.rmSync(tmp, { recursive: true });
});

test("renderHtml writes description, Open Graph and Twitter tags", async () => {
  const { renderHtml } = await import("../src/cli/template.ts");
  const html = renderHtml({
    md: "",
    title: 'A "talk"',
    description: "About <glide>",
    image: "./assets/cover.png",
    url: "https://example.com/talk/",
  });
  assert.match(html, /<meta name="description" content="About &lt;glide&gt;" \/>/);
  assert.match(html, /<meta property="og:title" content="A &quot;talk&quot;" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/example.com\/talk\/" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/example.com\/talk\/" \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/example.com\/talk\/assets\/cover.png" \/>/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);

  const bare = renderHtml({ md: "", title: "x" });
  assert.doesNotMatch(bare, /og:image|name="description"|rel="canonical"/);
  assert.match(bare, /<meta name="twitter:card" content="summary" \/>/);
});

test("rewriteHtmlUrls: local files the page loads, outside comments", async () => {
  const { rewriteHtmlUrls } = await import("../src/cli/build.ts");
  const html = [
    '<link rel="icon" href="./fav.png"><link rel="author" href="https://x/me">',
    "<script src=a.js></script><a href=\"./page.html\">x</a>",
    '<!-- <img src="old.png"> -->',
    "<img src='b c.png'>",
  ].join("\n");
  const seen: string[] = [];
  const out = rewriteHtmlUrls(html, (u) => (seen.push(u), `N(${u})`));
  assert.deepEqual(seen, ["./fav.png", "a.js", "b c.png"]);
  assert.match(out, /href="N\(\.\/fav\.png\)"/);
  assert.match(out, /<img src="old\.png">/);
  assert.match(out, /<a href="\.\/page\.html">/);
});

test("glide build with a template copies the files it loads", { skip: !fs.existsSync(cli) ? "run pnpm build first" : false }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glide-tpl-"));
  const dir = path.join(tmp, "deck");
  fs.mkdirSync(path.join(dir, "tpl"), { recursive: true });
  fs.mkdirSync(path.join(dir, "js"), { recursive: true });
  fs.writeFileSync(path.join(dir, "js", "mask.js"), "1");
  fs.writeFileSync(path.join(tmp, "fav.png"), "2");
  fs.writeFileSync(
    path.join(dir, "tpl", "page.html"),
    [
      '<!doctype html><html lang="ja"><head><meta name="glide"><link rel="icon" href="../fav.png"></head>',
      '<body><script src="./js/mask.js"></script><div id="glide-root"></div></body></html>',
    ].join("\n"),
  );
  const md = path.join(dir, "deck.md");
  fs.writeFileSync(md, "---\ntitle: T\ntemplate: ./tpl/page.html\n---\n# Hi\n");
  const out = path.join(tmp, "dist");
  const r = spawnSync(process.execPath, [cli, "build", "-o", out, md], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(out, "js", "mask.js")));
  assert.ok(fs.existsSync(path.join(out, "assets", "fav.png")));
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /href="\.\/assets\/fav\.png"/);
  assert.match(html, /<script src="\.\/js\/mask\.js"><\/script><div id="glide-root"><\/div>\n<script type="text\/markdown"/);
  fs.rmSync(tmp, { recursive: true });
});

test("glide pdf waits for async deck scripts", { skip: !chrome ? "Chrome not found" : !fs.existsSync(cli) ? "run pnpm build first" : false }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glide-ready-"));
  // Chrome writes document.title into the PDF: it shows whether the print waited.
  fs.writeFileSync(
    path.join(tmp, "late.mjs"),
    'export default async function () {\n  await new Promise((r) => setTimeout(r, 800));\n  document.title = "late-done";\n}\n',
  );
  const md = path.join(tmp, "deck.md");
  fs.writeFileSync(md, "---\ntitle: early\nscript: ./late.mjs\n---\n# One\n");
  const out = path.join(tmp, "deck.pdf");
  const r = spawnSync(process.execPath, [cli, "pdf", "-o", out, md], { encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(out, "latin1"), /\/Title \(late-done\)/);
  fs.rmSync(tmp, { recursive: true });
});
