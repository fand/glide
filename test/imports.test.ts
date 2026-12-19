import { test } from "node:test";
import assert from "node:assert/strict";
import { findImports, isLocalSpec } from "../src/cli/imports.ts";
import { findScripts } from "../src/cli/build.ts";

const specs = async (code: string) => (await findImports(code)).map((f) => f.spec);

test("isLocalSpec: ./, ../ and / only", () => {
  assert.equal(isLocalSpec("./a.mjs"), true);
  assert.equal(isLocalSpec("../a.mjs"), true);
  assert.equal(isLocalSpec("/a.mjs"), true);
  assert.equal(isLocalSpec("//cdn.example.com/a.mjs"), false);
  assert.equal(isLocalSpec("three"), false);
  assert.equal(isLocalSpec("https://esm.sh/x"), false);
  assert.equal(isLocalSpec("data:text/javascript,1"), false);
  assert.equal(isLocalSpec("a.mjs"), false);
});

test("findImports: static, re-export, side-effect and dynamic imports", async () => {
  const code = [
    'import { a } from "./a.mjs";',
    'export { b } from "./b.mjs";',
    'export * from "./c.mjs";',
    'import "./d.mjs";',
    'const e = await import("./e.mjs");',
  ].join("\n");
  assert.deepEqual(await findImports(code), [
    { spec: "./a.mjs", kind: "import" },
    { spec: "./b.mjs", kind: "import" },
    { spec: "./c.mjs", kind: "import" },
    { spec: "./d.mjs", kind: "import" },
    { spec: "./e.mjs", kind: "import" },
  ]);
});

test("findImports: skips non-literal dynamic imports", async () => {
  const code = ["const name = './x.mjs';", "import(name);", "import(`./locales/${name}.mjs`);", 'import("./" + name);'].join(
    "\n",
  );
  assert.deepEqual(await specs(code), []);
});

test("findImports: skips bare names and URLs", async () => {
  const code = [
    'import * as THREE from "three";',
    'import x from "https://esm.sh/x";',
    'import "data:text/javascript,1";',
    'import y from "//cdn.example.com/y.mjs";',
  ].join("\n");
  assert.deepEqual(await specs(code), []);
});

test("findImports: skips imports in comments and strings", async () => {
  const code = [
    '// import "./line.mjs";',
    '/* import "./block.mjs"; new URL("./c.png", import.meta.url) */',
    "const s = 'import \"./str.mjs\"';",
    'const t = `new URL("./t.png", import.meta.url)`;',
    'import "./real.mjs";',
  ].join("\n");
  assert.deepEqual(await specs(code), ["./real.mjs"]);
});

test("findImports: new URL(…, import.meta.url) with a literal", async () => {
  const code = [
    "const a = new URL('./a.png', import.meta.url);",
    'const b = new URL("./b.json", import.meta.url);',
    "const c = new URL(`./worker.js`, import.meta.url);",
    "const d = new URL(\n  './d.wasm',\n  import.meta.url,\n);",
  ].join("\n");
  assert.deepEqual(await findImports(code), [
    { spec: "./a.png", kind: "url" },
    { spec: "./b.json", kind: "url" },
    { spec: "./worker.js", kind: "url" },
    { spec: "./d.wasm", kind: "url" },
  ]);
});

test("findImports: skips new URL with ${} or another base", async () => {
  const code = [
    "const n = 1;",
    "new URL(`./img/${n}.png`, import.meta.url);",
    'new URL("./page.png", location.href);',
    "console.log(import.meta.url);",
  ].join("\n");
  assert.deepEqual(await specs(code), []);
});

test("findImports: an import with attributes may be any file type", async () => {
  const code = 'import data from "./data.json" with { type: "json" };';
  assert.deepEqual(await findImports(code), [{ spec: "./data.json", kind: "url" }]);
});

test("findImports: one entry per specifier, import wins, source order", async () => {
  const code = [
    'import "./z.mjs";',
    'const w = new URL("./a.mjs", import.meta.url);',
    'import "./m.mjs";',
    'import("./a.mjs");',
    'import "./z.mjs";',
  ].join("\n");
  assert.deepEqual(await findImports(code), [
    { spec: "./z.mjs", kind: "import" },
    { spec: "./a.mjs", kind: "import" },
    { spec: "./m.mjs", kind: "import" },
  ]);
});

test("findImports: keeps query and hash in the specifier", async () => {
  const code = ['import "./a.mjs?v=1";', 'new URL("./b.png#frag", import.meta.url);'].join("\n");
  assert.deepEqual(await specs(code), ["./a.mjs?v=1", "./b.png#frag"]);
});

test("findImports: throws on a syntax error", async () => {
  await assert.rejects(findImports('import "./a.mjs";\nconst s = `never closed'));
});

test("findScripts: src and inline modules, outside comments", () => {
  const html = [
    '<script src="./a.js"></script>',
    '<script type="module">import "./m.mjs";</script>',
    "<script>console.log('classic');</script>",
    '<!-- <script src="./old.js"></script> <script type="module">import "./old.mjs";</script> -->',
    "<script type=module>import './bare.mjs';</script>",
    '<script src="https://cdn.example.com/x.js"></script>',
  ].join("\n");
  assert.deepEqual(findScripts(html), {
    srcs: ["./a.js"],
    inline: ['import "./m.mjs";', "import './bare.mjs';"],
  });
});
