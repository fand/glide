import { ShaderTransition, type TransitionEffectContext, type TransitionUniforms } from "@vfx-js/core";

/** A shader transition class, e.g. `Glitch` from `@vfx-js/transitions`. */
export type ShaderClass = new (params?: any) => ShaderTransition<any>;

export type RegionParams = {
  inner: ShaderClass;
  innerParams?: object;
  /** Rects in element uv: [x, y, w, h], origin at the bottom left. */
  rects: [number, number, number, number][];
};

const MAX_RECTS = 8;

/**
 * Wrap a transition body so it runs inside each rect as if the rect were the
 * whole element. Outside the rects, show the current content.
 */
export function wrapBody(body: string): string {
  return `
uniform vec4 regionRects[${MAX_RECTS}];
uniform float regionCount;
vec4 region_;

vec4 regionReadFrom(vec2 p) {
  if (!inRange(p)) return vec4(0.0);
  return readFrom(region_.xy + p * region_.zw);
}
vec4 regionReadTo(vec2 p) {
  if (!inRange(p)) return vec4(0.0);
  return readTo(region_.xy + p * region_.zw);
}
vec2 regionResolution() { return resolution * region_.zw; }

#define readFrom regionReadFrom
#define readTo regionReadTo
#define resolution regionResolution()
#define transition regionInner
${body}
#undef transition
#undef resolution
#undef readTo
#undef readFrom

vec4 transition(vec2 uv, float t) {
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (float(i) >= regionCount) break;
    vec4 r = regionRects[i];
    vec2 p = (uv - r.xy) / r.zw;
    if (inRange(p)) {
      region_ = r;
      return regionInner(p, t);
    }
  }
  // The current content; readTo / readFrom swap in reverse.
  return reverse > 0.5 ? readFrom(uv) : readTo(uv);
}
`;
}

const bodies = new WeakMap<ShaderClass, string>();

/** Runs `inner` only inside `rects`. Works with `ShaderTransition` presets. */
export class Region extends ShaderTransition<RegionParams> {
  readonly name: string;
  readonly frag: string;
  #inner: ShaderTransition<any>;

  // Optional in the type only, so `Region` fits vfx-js's `TransitionClass`.
  constructor(params?: RegionParams) {
    super(params);
    if (!params) {
      throw new TypeError("glide: Region needs params.");
    }
    this.#inner = new params.inner(params.innerParams);
    this.name = `region(${this.#inner.name})`;
    let body = bodies.get(params.inner);
    if (body === undefined) {
      body = wrapBody(this.#inner.frag);
      bodies.set(params.inner, body);
    }
    this.frag = body;
    this.ease = this.#inner.ease;
  }

  uniforms(ctx: TransitionEffectContext): TransitionUniforms {
    const flat = new Float32Array(MAX_RECTS * 4);
    const rects = this.params.rects.slice(0, MAX_RECTS);
    rects.forEach((r, i) => flat.set(r, i * 4));
    return { ...this.#inner.uniforms(ctx), regionRects: flat, regionCount: rects.length };
  }
}

/**
 * Rects of `els` in `container` uv (origin at the bottom left), grown by `pad` CSS px
 * and, for list items, to the left over the outside marker.
 */
export function regionRects(container: HTMLElement, els: Element[], pad = 0): RegionParams["rects"] {
  const c = container.getBoundingClientRect();
  return els.map((el) => {
    const r = el.getBoundingClientRect();
    // An outside list marker sits left of the box; grow the rect so it changes with the text.
    // There is no API for the marker box, so guess its width from the font size.
    const cs = getComputedStyle(el);
    const marker =
      cs.display === "list-item" && cs.listStylePosition === "outside" ? parseFloat(cs.fontSize) * 1.5 : 0;
    const x = (r.left - pad - marker - c.left) / c.width;
    const w = (r.width + pad * 2 + marker) / c.width;
    const h = (r.height + pad * 2) / c.height;
    const y = 1 - (r.bottom + pad - c.top) / c.height;
    return [x, y, w, h];
  });
}
