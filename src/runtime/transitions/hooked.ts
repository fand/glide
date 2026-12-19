import type { Transition, TransitionClass, TransitionEase, TransitionEffectContext, TransitionRun } from "@vfx-js/core";

/** Called once per run, on the first animated frame. */
export type OnAnimate = (ease: TransitionEase, duration: number) => void;

export type Hook = {
  /** `cls` with the hook. Same subclass for the same class, so vfx-js keeps reusing its instance. */
  hooked<C extends TransitionClass<any>>(cls: C): C;
  /**
   * Fill the slot that the next run takes in `start()`. Returns a function
   * that clears it, unless a newer `set()` replaced it.
   */
  set(fn: OnAnimate): () => void;
  /**
   * The duration of the run that took `fn` in `start()`, or null if no run
   * did (it cut: reduced motion, a failed load or wrap, a newer run).
   * vfx-js calls `start()` before the mount, so the mount can read it.
   */
  started(fn: OnAnimate): number | null;
};

type AnyCtor = new (...args: any[]) => Transition;

/**
 * vfx-js calls `start()` before the new content is mounted, and `update()`
 * only once the animation plays (not while the old content is held). So the
 * first `update()` of a run is the moment the animation starts.
 *
 * One hook per deck, so two decks on a page never fire each other's callback.
 */
export function createHook(): Hook {
  let slot: OnAnimate | null = null;
  const durations = new WeakMap<OnAnimate, number>();
  const cache = new WeakMap<TransitionClass<any>, TransitionClass<any>>();

  function hooked<C extends TransitionClass<any>>(cls: C): C {
    let sub = cache.get(cls);
    if (!sub) {
      // No `ease` / `name` / `overflow` fields here: a field would reset the parent's value.
      sub = class extends (cls as unknown as AnyCtor) {
        #onAnimate: OnAnimate | null = null;
        #duration = 0;
        start(run: TransitionRun): void {
          super.start?.(run);
          this.#onAnimate = slot;
          this.#duration = run.duration;
          if (slot) {
            durations.set(slot, run.duration);
          }
        }
        update(ctx: TransitionEffectContext): void {
          const fn = this.#onAnimate;
          this.#onAnimate = null;
          fn?.(this.ease ?? "smoothstep", this.#duration);
          super.update?.(ctx);
        }
        end(): void {
          this.#onAnimate = null;
          super.end?.();
        }
      };
      cache.set(cls, sub);
    }
    return sub as C;
  }

  return {
    hooked,
    set(fn) {
      slot = fn;
      return () => {
        if (slot === fn) {
          slot = null;
        }
      };
    },
    started(fn) {
      return durations.get(fn) ?? null;
    },
  };
}
