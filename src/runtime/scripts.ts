/**
 * Slide scripts and their lifecycle.
 *
 * Slides are mounted with innerHTML, so their <script> tags would never run.
 * After a slide mounts, glide replaces each <script> with a fresh copy, in
 * document order:
 * - Inline scripts run on every mount. Classic ones are wrapped in a block so
 *   top-level `let` / `const` do not clash with the previous mount.
 * - Inline scripts get a `glide` bound to this mount (`__glideScope(id)`).
 * - External scripts (`src`) load once per page; later mounts skip them.
 * - A classic script waits for the external scripts before it.
 *
 * The deck adds cleanups per section with `addCleanup`; `unmountScripts` runs them.
 */

type Cleanup = () => void;

const cleanups = new WeakMap<HTMLElement, Cleanup[]>();
const loaded = new Set<string>();

/** Run `fn` when `section` unmounts. */
export function addCleanup(section: HTMLElement, fn: Cleanup): void {
  const list = cleanups.get(section) ?? [];
  list.push(fn);
  cleanups.set(section, list);
}

/** The line that gives a slide script its bound `glide`. */
export function scopeLine(scopeId: number): string {
  return `const glide = __glideScope(${scopeId});`;
}

/**
 * Wrap an inline classic script so a second run does not redeclare its
 * top-level bindings. The scope line shares the `{` line, so the script's
 * lines shift by one, as before.
 */
export function wrapClassic(code: string, scopeId: number): string {
  return `{${scopeLine(scopeId)}\n${code}\n}`;
}

/** Prefix an inline module script with its scope line. Imports are hoisted, so they may follow it. */
export function wrapModule(code: string, scopeId: number): string {
  return `${scopeLine(scopeId)}\n${code}`;
}

function isModule(s: HTMLScriptElement): boolean {
  return s.type === "module";
}

function isClassic(s: HTMLScriptElement): boolean {
  const t = s.type.trim().toLowerCase();
  return t === "" || t === "text/javascript" || t === "application/javascript";
}

function copy(old: HTMLScriptElement): HTMLScriptElement {
  const s = document.createElement("script");
  for (const a of old.attributes) {
    s.setAttribute(a.name, a.value);
  }
  return s;
}

function waitLoad(s: HTMLScriptElement): Promise<void> {
  return new Promise((resolve) => {
    s.addEventListener("load", () => resolve(), { once: true });
    s.addEventListener("error", () => {
      console.error(`glide: failed to load script ${s.src}`);
      resolve();
    }, { once: true });
  });
}

/**
 * Run the scripts of the mounted `section`. Inline ones get the `glide` of
 * `scopeId`. Resolves when they have all started.
 */
export async function mountScripts(section: HTMLElement, scopeId: number): Promise<void> {
  for (const old of [...section.querySelectorAll("script")]) {
    if (!section.isConnected) {
      return;
    }
    if (!isClassic(old) && !isModule(old)) {
      continue; // data blocks (e.g. type="x-shader/x-fragment") stay as they are
    }
    const src = old.getAttribute("src");
    if (src) {
      const url = new URL(src, document.baseURI).href;
      if (loaded.has(url)) {
        old.remove();
        continue;
      }
      loaded.add(url);
      const s = copy(old);
      s.async = false;
      const done = waitLoad(s);
      old.replaceWith(s);
      await done;
      continue;
    }
    const s = copy(old);
    const code = old.textContent ?? "";
    s.textContent = isModule(old) ? wrapModule(code, scopeId) : wrapClassic(code, scopeId);
    old.replaceWith(s);
  }
}

/** Run the cleanups added for `section`, in the order added. */
export function unmountScripts(section: HTMLElement): void {
  const list = cleanups.get(section) ?? [];
  cleanups.delete(section);
  for (const fn of list) {
    try {
      fn();
    } catch (e) {
      console.error("glide: unmount cleanup failed:", e);
    }
  }
}
