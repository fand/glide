import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { scopeLine, wrapClassic, wrapModule } from "../src/runtime/scripts.ts";
import { rewriteMedia } from "../src/cli/build.ts";

test("wrapped classic scripts can run again", () => {
  const code = "const n = 1; let m = 2; function f() { return n + m; } globalThis.out = f();";
  const ctx = vm.createContext({});
  assert.throws(() => {
    vm.runInContext(code, ctx);
    vm.runInContext(code, ctx);
  }, /already been declared/);
  const ctx2 = vm.createContext({ __glideScope: () => ({}) });
  vm.runInContext(wrapClassic(code, 1), ctx2);
  vm.runInContext(wrapClassic(code, 2), ctx2);
  assert.equal(vm.runInContext("out", ctx2), 3);
});

test("scopeLine binds glide to the scope id", () => {
  assert.equal(scopeLine(12), "const glide = __glideScope(12);");
});

test("wrapped classic scripts get their own glide, one line down", () => {
  const code = "const a = 1;\nglobalThis.seen = [glide.id, a];";
  const out = wrapClassic(code, 5);
  const lines = out.split("\n");
  assert.equal(lines[0], `{${scopeLine(5)}`);
  assert.equal(lines.slice(1, -1).join("\n"), code, "user code intact, shifted by one line");
  assert.equal(lines.at(-1), "}");
  const ctx = vm.createContext({ __glideScope: (id: number) => ({ id }), glide: "window glide" });
  vm.runInContext(out, ctx);
  // An array from the vm context has another realm's prototype.
  assert.equal(vm.runInContext("JSON.stringify(seen)", ctx), "[5,1]");
  assert.equal(vm.runInContext("glide", ctx), "window glide", "the outer glide is untouched");
});

test("module scripts get the scope line first, imports after it", () => {
  const code = 'import { x } from "./x.js";\nglide.mount("#c", () => x());';
  const out = wrapModule(code, 9);
  const lines = out.split("\n");
  assert.equal(lines[0], scopeLine(9));
  assert.equal(lines.slice(1).join("\n"), code, "user code intact, shifted by one line");
  assert.match(lines[1], /^import /);
});

test("build rewrites script, iframe, audio, source, track, link, embed, object", () => {
  const md = [
    '<script src="lib/app.js"></script>',
    '<script src="https://cdn.example/p5.js"></script>',
    '<iframe src="frame.html" width="640"></iframe>',
    '<audio controls src="beep.m4a"></audio>',
    '<video><source src="clip.webm" type="video/webm"><track src="subs.vtt" kind="captions"></video>',
    '<link rel="stylesheet" href="slide.css">',
    '<embed src="doc.pdf"><object data="pic.svg"></object>',
    '<a href="other.html">not an asset</a>',
    '<div data-src="x.png" data-x="y"></div>',
  ].join("\n");
  const seen: string[] = [];
  const out = rewriteMedia(md, (u) => {
    seen.push(u);
    return `./assets/${u}`;
  });
  assert.deepEqual(seen, [
    "lib/app.js",
    "frame.html",
    "beep.m4a",
    "clip.webm",
    "subs.vtt",
    "slide.css",
    "doc.pdf",
    "pic.svg",
  ]);
  assert.match(out, /<a href="other.html">/);
  assert.match(out, /https:\/\/cdn.example\/p5.js/);
  assert.match(out, /<div data-src="x.png" data-x="y">/);
});
