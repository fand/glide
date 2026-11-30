import type { TransitionClass } from "@vfx-js/core";
import type { TransitionDef, TransitionParams } from "./types.ts";

export type TransitionMap = Map<string, TransitionDef>;

/** Uniforms for one frame, made from the transition's params. */
export type UniformsFn = (params: TransitionParams) => Record<string, unknown>;

/** A `ShaderTransition` class for a shader body. */
export async function shaderClass(
  name: string,
  frag: string,
  uniforms?: UniformsFn,
): Promise<TransitionClass<any>> {
  const { ShaderTransition } = await import("@vfx-js/core");
  return class extends ShaderTransition<TransitionParams> {
    readonly name = name;
    readonly frag = frag;
    uniforms() {
      return (uniforms?.(this.params) ?? {}) as never;
    }
  };
}

/**
 * Make a transition from a user shader body. Returns null (and logs why)
 * when the body is not usable.
 */
export function customTransition(name: string, src: string): TransitionDef | null {
  if (/^\s*#\s*version\b/m.test(src)) {
    console.error(
      `glide: custom transition "${name}" must not contain #version; glide adds "#version 300 es" and precision itself.`,
    );
    return null;
  }
  if (!/\bvec4\s+transition\s*\(/.test(src)) {
    console.error(`glide: custom transition "${name}" must define vec4 transition(vec2 uv, float t).`);
    return null;
  }
  let cls: Promise<TransitionClass<any>> | null = null;
  let warned = false;
  return {
    name,
    load: () => (cls ??= shaderClass(name, src)),
    parseArgs(args) {
      if (args.length > 0 && !warned) {
        warned = true;
        console.warn(`glide: custom transition "${name}" takes no args; ignoring "${args.join(" ")}".`);
      }
      return undefined;
    },
  };
}

/** Build a per-deck map of custom transitions from name -> GLSL source. */
export function customTransitions(shaders: Record<string, string> = {}): TransitionMap {
  const map: TransitionMap = new Map();
  for (const [name, src] of Object.entries(shaders)) {
    const def = customTransition(name.toLowerCase(), src);
    if (def) {
      map.set(def.name, def);
    }
  }
  return map;
}
