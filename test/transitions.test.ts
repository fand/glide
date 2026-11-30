import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTransition, transitionNames } from "../src/runtime/transitions/index.ts";
import { parseTransition } from "../src/runtime/frontmatter.ts";
import { parseDatamoshArgs, parseDirection, parseZoomInArgs, parseTileArgs } from "../src/runtime/transitions/index.ts";

const resolve = (s: string) => resolveTransition(parseTransition(s));

test("registry and aliases", () => {
  assert.equal(resolve("crossfade")?.def.name, "crossfade");
  assert.equal(resolve("fade")?.def.name, "fade");
  assert.equal(resolve("swipe")?.def.name, "swipe");
  assert.equal(resolve("slide")?.def.name, "swipe");
  assert.equal(resolve("SWIPE")?.def.name, "swipe");
  assert.equal(resolve("none"), null);
});

test("all transitions and aliases resolve", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const expected: Record<string, string> = {
    crossfade: "crossfade",
    fade: "fade",
    swipe: "swipe",
    slide: "swipe",
    zoom: "zoom",
    zoom_blur: "zoom_blur",
    "zoom-blur": "zoom_blur",
    zoom_in: "zoom_in",
    "zoom-in": "zoom_in",
    crosszoom: "crosszoom",
    "cross-zoom": "crosszoom",
    cross_zoom: "crosszoom",
    glitch_slide: "glitch_slide",
    "glitch-slide": "glitch_slide",
    glitch: "glitch",
    datamosh: "datamosh",
    pixelsort: "pixelsort",
    distort_fade: "distort_fade",
    "distort-fade": "distort_fade",
    jpeg_glitch: "jpeg_glitch",
    "jpeg-glitch": "jpeg_glitch",
    lens_distortion: "lens_distortion",
    "lens-distortion": "lens_distortion",
    lens: "lens_distortion",
    pixel_scan: "pixel_scan",
    "pixel-scan": "pixel_scan",
    pixel_stretch: "pixel_stretch",
    "pixel-stretch": "pixel_stretch",
    slit_scan: "slit_scan",
    "slit-scan": "slit_scan",
    tile: "tile",
  };
  for (const [name, def] of Object.entries(expected)) {
    assert.equal(resolve(name)?.def.name, def, name);
  }
  assert.deepEqual(transitionNames().sort(), [
    "crossfade",
    "crosszoom",
    "datamosh",
    "distort_fade",
    "fade",
    "glitch",
    "glitch_slide",
    "jpeg_glitch",
    "lens_distortion",
    "pixel_scan",
    "pixel_stretch",
    "pixelsort",
    "slit_scan",
    "swipe",
    "tile",
    "zoom",
    "zoom_blur",
    "zoom_in",
  ]);
  assert.equal(warn.mock.callCount(), 0);
});

test("built-ins load their @vfx-js/transitions class", async () => {
  for (const name of transitionNames()) {
    const cls = await resolve(name)!.def.load();
    assert.equal(new cls().name, name);
  }
});

test("unknown falls back to crossfade with a warning", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  assert.equal(resolve("wobble")?.def.name, "crossfade");
  assert.equal(warn.mock.callCount(), 1);
});

test("swipe and pixelsort args", (t) => {
  t.mock.method(console, "warn", () => {});
  assert.deepEqual(resolve("swipe")?.params, { direction: "left" });
  assert.deepEqual(resolve("swipe right")?.params, { direction: "right" });
  assert.deepEqual(resolve("slide up")?.params, { direction: "up" });
  assert.deepEqual(resolve("swipe sideways")?.params, { direction: "left" });
  assert.deepEqual(resolve("pixelsort")?.params, { direction: "up" });
  assert.deepEqual(resolve("pixelsort left")?.params, { direction: "left" });
  assert.deepEqual(resolve("pixel_scan")?.params, { direction: "right" });
  assert.deepEqual(resolve("pixel_scan center")?.params, { direction: "center" });
  assert.equal(resolve("tile")?.params, undefined);
  assert.deepEqual(resolve("tile left square 8")?.params, {
    direction: "left",
    shape: "square",
    count: 8,
  });
  assert.equal(resolve("crossfade whatever")?.params, undefined);
});

test("arg parsers", () => {
  assert.deepEqual(parseDatamoshArgs([]), { blockSize: 32 });
  assert.deepEqual(parseDatamoshArgs(["16"]), { blockSize: 16 });
  assert.deepEqual(parseDatamoshArgs(["big"]), { blockSize: 32 });
  assert.deepEqual(parseDatamoshArgs(["1"]), { blockSize: 32 });
  assert.deepEqual(parseDirection([], "up"), { direction: "up" });
  assert.deepEqual(parseDirection(["x", "down"], "up"), { direction: "down" });
  assert.deepEqual(parseDirection(["center"], "up"), { direction: "up" });
  assert.deepEqual(parseTileArgs(["0", "x"]), undefined);
  assert.deepEqual(parseTileArgs(["hex", "center", "12.4"]), {
    shape: "hex",
    direction: "center",
    count: 12,
  });
});

test("zoom_in center args", () => {
  assert.equal(parseZoomInArgs([]), undefined);
  assert.deepEqual(parseZoomInArgs(["0.2", "0.8"]), { x: 0.2, y: 0.8 });
  assert.deepEqual(parseZoomInArgs(["0.3"]), { x: 0.3, y: 0.3 });
  assert.deepEqual(parseZoomInArgs(["top", "left"]), { x: 0, y: 0 });
  assert.deepEqual(parseZoomInArgs(["bottom-right"]), { x: 1, y: 1 });
  assert.deepEqual(parseZoomInArgs(["right"]), { x: 1 });
  assert.deepEqual(parseZoomInArgs(["mirror", "top"]), { mirror: true, y: 0 });
  // Params by name win over words.
  assert.deepEqual(resolve("zoom_in top")!.params, { y: 0 });
  const t = { ...parseTransition("zoom_in top left"), params: { y: 0.25 } };
  assert.deepEqual(resolveTransition(t)!.params, { x: 0, y: 0.25 });
});
