import { addCleanup } from "./scripts.ts";
import type { Glide, MountFn, State } from "./types.ts";

/** Ids for `mountScripts`, unique across every deck on the page. */
let scopeSeq = 0;

/**
 * The `glide` of each slide script, by scope id, for every deck on the page.
 * At unmount the entry becomes its deck's dead scope; `glide.destroy()` drops
 * the deck's entries.
 */
const scopes = new Map<number, Glide>();
/** For an id no deck knows (its deck is destroyed): `mount` and `waitFor` do nothing. */
const goneScope = { mount: () => () => {}, waitFor: () => {} };
(globalThis as { __glideScope?: (id: number) => unknown }).__glideScope = (id) =>
  scopes.get(id) ?? goneScope;

/** Run the cleanups in `live` (each removes itself). */
function runLive(live: Set<() => void>): void {
  for (const fn of [...live]) {
    fn();
  }
}

export type Mounts = {
  /** `glide.mount()`: a deck-wide registration. */
  register: Glide["mount"];
  /**
   * Set up a slide that was just mounted: run the deck-wide `mount()`
   * functions on it, then make the `glide` its scripts get. Returns the scope
   * id for `mountScripts`.
   */
  onMount(section: HTMLElement, index: number): number;
  /** Drop every registration and scope of this deck. */
  clear(): void;
};

/** `glide.mount()` and the per-slide `glide` of slide scripts. `glide` is the deck they inherit from. */
export function createMounts(state: State, glide: () => Glide): Mounts {
  /** Deck-wide registrations; `live` holds the cleanups of the mounted slide. */
  const mounts = new Set<{ selector: string; fn: MountFn; live: Set<() => void> }>();
  /** Scope ids this deck made, so `clear()` can drop them. */
  const scopeIds = new Set<number>();
  let dead: Glide | null = null;

  /** The `glide` of a slide script whose slide is gone: `mount` does nothing. */
  function deadScope(): Glide {
    if (!dead) {
      dead = Object.create(glide()) as Glide;
      dead.mount = () => () => {};
    }
    return dead;
  }

  /**
   * Call `fn` on the matches in `section`, if it is still the mounted slide.
   * Each cleanup goes to `live` and to the section's unmount list, and runs once.
   */
  function mountIn(section: HTMLElement, index: number, selector: string, fn: MountFn, live: Set<() => void>): void {
    if (section !== state.mounted || state.destroyed) {
      return;
    }
    const els: Element[] = section.matches(selector) ? [section] : [];
    els.push(...section.querySelectorAll(selector));
    const keep = (cleanup: unknown) => {
      if (typeof cleanup !== "function") {
        return;
      }
      let done = false;
      const run = () => {
        if (done) {
          return;
        }
        done = true;
        live.delete(run);
        try {
          cleanup();
        } catch (e) {
          console.error("glide: mount cleanup failed:", e);
        }
      };
      // A promise that settles after the slide is gone: clean up now.
      if (section !== state.mounted || state.destroyed) {
        run();
        return;
      }
      live.add(run);
      addCleanup(section, run);
    };
    for (const e of els) {
      let r: ReturnType<MountFn>;
      try {
        r = fn(e, { slide: section, index });
      } catch (err) {
        console.error("glide: mount failed:", err);
        continue;
      }
      if (r instanceof Promise) {
        r.then(keep, (err: unknown) => console.error("glide: mount failed:", err));
      } else {
        keep(r);
      }
    }
  }

  /** A `glide` for the scripts of `section`: its `mount` is for this mount only. */
  function bindScope(section: HTMLElement, index: number): Glide {
    const bound = Object.create(glide()) as Glide;
    bound.mount = (selector, fn) => {
      const live = new Set<() => void>();
      mountIn(section, index, selector, fn as MountFn, live);
      return () => runLive(live);
    };
    return bound;
  }

  return {
    register(selector, fn) {
      if (state.destroyed) {
        return () => {};
      }
      const m = { selector, fn: fn as MountFn, live: new Set<() => void>() };
      mounts.add(m);
      if (state.mounted) {
        mountIn(state.mounted, state.mountedIndex, selector, m.fn, m.live);
      }
      return () => {
        mounts.delete(m);
        runLive(m.live);
      };
    },
    onMount(section, index) {
      // Sync, so the slide is set up before its first capture.
      for (const m of [...mounts]) {
        mountIn(section, index, m.selector, m.fn, m.live);
      }
      const scopeId = ++scopeSeq;
      scopes.set(scopeId, bindScope(section, index));
      scopeIds.add(scopeId);
      addCleanup(section, () => {
        if (scopeIds.has(scopeId)) {
          scopes.set(scopeId, deadScope());
        }
      });
      return scopeId;
    },
    clear() {
      mounts.clear();
      for (const id of scopeIds) {
        scopes.delete(id);
      }
      scopeIds.clear();
    },
  };
}
