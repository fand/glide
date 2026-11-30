import type { Transition } from "../frontmatter.ts";
import type { TransitionDef, TransitionParams } from "./types.ts";
import { customTransition, type TransitionMap } from "./custom.ts";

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

export function parseDatamoshArgs(args: string[]): { blockSize: number } {
  const n = Number(args[0]);
  return { blockSize: Number.isFinite(n) && n >= 2 ? Math.round(n) : 32 };
}

const REGISTRY = new Map<string, TransitionDef>();
const ALIASES = new Map<string, string>([
  ["slide", "swipe"],
]);

export function registerTransition(def: TransitionDef, aliases: string[] = []): void {
  REGISTRY.set(def.name, def);
  for (const a of aliases) {
    ALIASES.set(a, def.name);
  }
}

registerTransition(preset("crossfade", "Crossfade"));
// Fade the old slide out fully, then fade the new one in.
registerTransition(
  customTransition(
    "fade",
    `vec4 transition(vec2 uv, float t) {
  return t < 0.5 ? readFrom(uv) * (1.0 - 2.0 * t) : readTo(uv) * (2.0 * t - 1.0);
}`,
  ) as TransitionDef,
);
registerTransition(preset("swipe", "Swipe", (args) => parseDirection(args, "left")));
registerTransition(preset("zoom", "Zoom"));
registerTransition(preset("zoom_blur", "ZoomBlur"), ["zoom-blur"]);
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
