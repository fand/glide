import type { Transition } from "../frontmatter.ts";
import type { TransitionDef, TransitionParams } from "./types.ts";
import { shaderClass, type TransitionMap, type UniformsFn } from "./custom.ts";
import { FADE, ZOOM_IN } from "./shaders.ts";

export type { TransitionDef, TransitionParams } from "./types.ts";
export { customTransition, customTransitions, type TransitionMap } from "./custom.ts";

type Presets = typeof import("@vfx-js/transitions");

/** A built-in from `@vfx-js/transitions`, loaded on first use. */
function preset(
  name: string,
  key: keyof Presets,
  parseArgs?: TransitionDef["parseArgs"],
): TransitionDef {
  return {
    name,
    load: async () => (await import("@vfx-js/transitions"))[key] as never,
    parseArgs,
  };
}

/** One of glide's own shaders (`shaders.ts`). */
function shader(
  name: string,
  frag: string,
  opts: { parseArgs?: TransitionDef["parseArgs"]; uniforms?: UniformsFn } = {},
): TransitionDef {
  let cls: ReturnType<typeof shaderClass> | null = null;
  return {
    name,
    load: () => (cls ??= shaderClass(name, frag, opts.uniforms)),
    parseArgs: opts.parseArgs,
  };
}

const DIRECTIONS = ["left", "right", "up", "down"];

/** First arg that names a direction, else `fallback`. */
export function parseDirection(
  args: string[],
  fallback: string,
  allowed: string[] = DIRECTIONS,
): { direction: string } {
  return { direction: args.find((a) => allowed.includes(a)) ?? fallback };
}

/** `tile [direction] [hex|square] [count]`, in any order. Missing words keep the preset's defaults. */
export function parseTileArgs(args: string[]): TransitionParams | undefined {
  const params: TransitionParams = {};
  for (const a of args) {
    const n = Number(a);
    if ([...DIRECTIONS, "center"].includes(a)) {
      params.direction = a;
    } else if (a === "hex" || a === "square") {
      params.shape = a;
    } else if (Number.isFinite(n) && n >= 1) {
      params.count = Math.round(n);
    }
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

const POSITIONS: Record<string, { x?: number; y?: number }> = {
  left: { x: 0 },
  right: { x: 1 },
  top: { y: 0 },
  bottom: { y: 1 },
  center: { x: 0.5, y: 0.5 },
};

/**
 * `zoom_in` args: center `x y` as numbers in 0–1 from the top left, or words
 * `left`, `right`, `top`, `bottom`, `center` (also `top-left`, ...); `mirror`.
 */
export function parseZoomInArgs(args: string[]): TransitionParams | undefined {
  const params: TransitionParams = {};
  const nums: number[] = [];
  for (const a of args) {
    const n = Number(a);
    if (a !== "" && Number.isFinite(n)) {
      nums.push(n);
      continue;
    }
    if (a === "mirror") {
      params.mirror = true;
      continue;
    }
    for (const w of a.split("-")) {
      Object.assign(params, POSITIONS[w]);
    }
  }
  if (nums.length > 0) {
    params.x = nums[0];
    params.y = nums[1] ?? nums[0];
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

/**
 * `zoom_in` uniforms: `x`/`y` (0–1 from the top left) as a uv point with y up,
 * `zoom`, the scale the old slide reaches (default 3, at least 1),
 * and `mirror`, which fills the space around the small new slide with its mirror image.
 */
function zoomInUniforms(p: TransitionParams) {
  return {
    center: [num(p.x, 0.5), 1 - num(p.y, 0.5)],
    zoom: Math.max(1, num(p.zoom, 3)),
    mirror: p.mirror === true ? 1 : 0,
  };
}

export function parseDatamoshArgs(args: string[]): { blockSize: number } {
  const n = Number(args[0]);
  return { blockSize: Number.isFinite(n) && n >= 2 ? Math.round(n) : 32 };
}

const REGISTRY = new Map<string, TransitionDef>();
const ALIASES = new Map<string, string>([
  ["slide", "swipe"],
]);

/**
 * Add a transition for every deck on the page. A def with the name of a
 * built-in replaces it. Call it before `run()`.
 *
 * @param def The transition.
 * @param aliases Other names for it.
 * @example
 * ```js
 * import { registerTransition, run } from "@fand/glide";
 * import { Glitch } from "@vfx-js/transitions";
 *
 * registerTransition({ name: "my_glitch", load: async () => Glitch });
 * run(md); // <!-- transition: my_glitch -->
 * ```
 */
export function registerTransition(def: TransitionDef, aliases: string[] = []): void {
  REGISTRY.set(def.name, def);
  for (const a of aliases) {
    ALIASES.set(a, def.name);
  }
}

registerTransition(preset("crossfade", "Crossfade"));
registerTransition(shader("fade", FADE));
registerTransition(preset("swipe", "Swipe", (args) => parseDirection(args, "left")));
registerTransition(preset("zoom", "Zoom"));
registerTransition(preset("zoom_blur", "ZoomBlur"), ["zoom-blur"]);
registerTransition(
  shader("zoom_in", ZOOM_IN, { parseArgs: parseZoomInArgs, uniforms: zoomInUniforms }),
  ["zoom-in"],
);
registerTransition(preset("crosszoom", "Crosszoom"), ["cross-zoom", "cross_zoom"]);
registerTransition(preset("glitch_slide", "GlitchSlide"), ["glitch-slide"]);
registerTransition(preset("glitch", "Glitch"));
registerTransition(preset("datamosh", "Datamosh", parseDatamoshArgs));
registerTransition(preset("pixelsort", "Pixelsort", (args) => parseDirection(args, "up")));
registerTransition(preset("distort_fade", "DistortFade"), ["distort-fade"]);
registerTransition(preset("jpeg_glitch", "JpegGlitch"), ["jpeg-glitch"]);
registerTransition(preset("lens_distortion", "LensDistortion"), ["lens-distortion", "lens"]);
registerTransition(
  preset("pixel_scan", "PixelScan", (args) =>
    parseDirection(args, "right", [...DIRECTIONS, "center"]),
  ),
  ["pixel-scan"],
);
registerTransition(preset("pixel_stretch", "PixelStretch"), ["pixel-stretch"]);
registerTransition(preset("slit_scan", "SlitScan"), ["slit-scan"]);
registerTransition(preset("tile", "Tile", parseTileArgs));

/** Names of all registered transitions (not aliases). */
export function transitionNames(): string[] {
  return [...REGISTRY.keys()];
}

export type ResolvedTransition = { def: TransitionDef; params: TransitionParams | undefined };

const warned = new Set<string>();

/**
 * Look up a transition: the deck's own (`local`) first, then the built-ins.
 * Returns null for `none`. Unknown names fall back to crossfade.
 * Params written by name (`direction: right`) win over words (`pixelsort right`).
 */
export function resolveTransition(t: Transition, local?: TransitionMap): ResolvedTransition | null {
  const name = t.name.toLowerCase();
  if (name === "none") {
    return null;
  }
  let def = local?.get(name) ?? REGISTRY.get(ALIASES.get(name) ?? name);
  if (!def) {
    if (!warned.has(name)) {
      warned.add(name);
      console.warn(`glide: unknown transition "${t.name}", using crossfade`);
    }
    def = REGISTRY.get("crossfade") as TransitionDef;
  }
  const fromArgs = def.parseArgs?.(t.args);
  const params = fromArgs || t.params ? { ...fromArgs, ...t.params } : undefined;
  return { def, params };
}
