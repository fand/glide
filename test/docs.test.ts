import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const md = fileURLToPath(new URL("../docs/index.md", import.meta.url));

test("API reference in docs/index.md matches the source", () => {
  const gen = fileURLToPath(new URL("../scripts/gen-api.ts", import.meta.url));
  const r = spawnSync(process.execPath, ["--experimental-strip-types", gen, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test("glide build docs/index.md", { skip: !fs.existsSync(cli) ? "run pnpm build first" : false }, () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "glide-docs-"));
  const r = spawnSync(process.execPath, [cli, "build", "-o", out, md], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /missing file/);
  for (const f of ["index.html", "glide.js", "docs.css", "glass.js"]) {
    assert.ok(fs.existsSync(path.join(out, f)), f);
  }
  // The site is served under /glide/ on GitHub Pages: no root-relative URLs.
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.doesNotMatch(html, /\s(?:src|href)\s*=\s*["']?\/(?!\/)/);
  fs.rmSync(out, { recursive: true });
});
