/**
 * A small typed emitter for `glide.on()`. `Events` maps each event name to its
 * detail type.
 */

export type Listener<T> = (detail: T) => void;

export type Emitter<Events> = {
  /** Returns a function that removes the listener. Adding the same fn twice adds it once. */
  on<K extends keyof Events>(name: K, fn: Listener<Events[K]>): () => void;
  /** A listener that throws is logged and does not stop the others. */
  emit<K extends keyof Events>(name: K, detail: Events[K]): void;
  /** Remove all listeners. `on()` still works after it. */
  clear(): void;
};

export function createEmitter<Events>(): Emitter<Events> {
  const listeners = new Map<keyof Events, Set<Listener<any>>>();
  return {
    on(name, fn) {
      let set = listeners.get(name);
      if (!set) {
        set = new Set();
        listeners.set(name, set);
      }
      set.add(fn);
      return () => {
        listeners.get(name)?.delete(fn);
      };
    },
    emit(name, detail) {
      const set = listeners.get(name);
      if (!set) {
        return;
      }
      // A copy, so listeners that add or remove listeners don't change this round.
      for (const fn of [...set]) {
        try {
          fn(detail);
        } catch (e) {
          console.error(`glide: a "${String(name)}" listener threw.`, e);
        }
      }
    },
    clear() {
      listeners.clear();
    },
  };
}
