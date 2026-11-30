import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapBody } from "../src/runtime/transitions/region.ts";

const BODY = `uniform float amount;
vec4 transition(vec2 uv, float t) {
  return mix(readFrom(uv), readTo(uv + resolution * 0.0), t * amount);
}`;

const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

test("wrapBody keeps the body inside the macro section", () => {
  const out = wrapBody(BODY);
  assert.ok(out.includes(BODY));
  const start = out.indexOf("#define transition regionInner");
  const end = out.indexOf("#undef transition");
  assert.ok(start >= 0 && start < out.indexOf(BODY) && out.indexOf(BODY) < end);
});

test("wrapBody defines transition() once outside the macros", () => {
  const out = wrapBody(BODY);
  const after = out.slice(out.indexOf("#undef readFrom"));
  assert.equal(count(after, /\bvec4\s+transition\s*\(/g), 1);
  // The only other one is the inner body's, renamed by the macro.
  assert.equal(count(out, /\bvec4\s+transition\s*\(/g), 2);
});

test("wrapBody undefines every macro it defines", () => {
  const out = wrapBody(BODY);
  const defined = [...out.matchAll(/^#define (\w+)/gm)].map((m) => m[1]).sort();
  const undefined_ = [...out.matchAll(/^#undef (\w+)/gm)].map((m) => m[1]).sort();
  assert.deepEqual(defined, ["readFrom", "readTo", "resolution", "transition"]);
  assert.deepEqual(undefined_, defined);
});
