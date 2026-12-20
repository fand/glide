import type { Glide, GlideScript } from "./types.ts";

/**
 * Run the frontmatter `script` files once, in order, after the deck is in the DOM.
 * `.mjs` loads as a module; if its default export is a function, call it with the glide object.
 * Other files load as classic scripts.
 * Resolves once every script has run (or failed), or the deck is destroyed.
 */
export function runDeckScripts(glide: Glide, srcs: string[], base: URL): Promise<void> {
  if (srcs.length === 0) {
    return Promise.resolve();
  }
  let destroyed = false;
  const els: HTMLScriptElement[] = [];
  const cleanups: (() => void)[] = [];
  const addCleanup = (fn: unknown) => {
    if (typeof fn !== "function") {
      return;
    }
    if (destroyed) {
      fn();
    } else {
      cleanups.push(fn as () => void);
    }
  };
  const load = async (src: string) => {
    const url = new URL(src, base).href;
    if (/\.mjs(?:[?#]|$)/i.test(src)) {
      const mod = (await import(/* @vite-ignore */ url)) as { default?: unknown };
      if (typeof mod.default === "function" && !destroyed) {
        addCleanup(await (mod.default as GlideScript)(glide));
      }
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = url;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`failed to load ${url}`));
      els.push(s);
      document.head.appendChild(s);
    });
  };

  const destroy = glide.destroy;
  glide.destroy = () => {
    destroyed = true;
    for (const fn of cleanups.splice(0)) {
      try {
        fn();
      } catch (e) {
        console.error("glide: script cleanup failed:", e);
      }
    }
    for (const s of els) {
      s.remove();
    }
    destroy.call(glide);
  };

  return (async () => {
    for (const src of srcs) {
      if (destroyed) {
        return;
      }
      try {
        await load(src);
      } catch (e) {
        console.error(`glide: script "${src}" failed:`, e);
      }
    }
  })();
}
