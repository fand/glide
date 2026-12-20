import { createEmitter } from "./events.ts";
import { parse } from "./parse.ts";
import slideCss from "./slide.css?inline";
import themesCss from "./themes.css?inline";
import hljsCss from "highlight.js/styles/github-dark.css?inline";
import { attachTransitions, type Transitions } from "./stage.ts";
import { customTransitions } from "./transitions/custom.ts";
import { mountScripts, unmountScripts } from "./scripts.ts";
import { changedSteps, formatHash, parseHash, stepNumbers } from "./steps.ts";
import { createReady, mediaReady, stylesheetReady } from "./ready.ts";
import { createRenderer, el, fitCode, stepElements } from "./render.ts";
import { attachPrintShortcut, runPrint, type PrintArgs } from "./print.ts";
import { createOverlay } from "./overlay.ts";
import { attachInput, toggleFullscreen } from "./input.ts";
import { createMounts } from "./mounts.ts";
import { runDeckScripts } from "./deck-scripts.ts";
import type {
  Direction,
  Glide,
  GlideEvents,
  RunOpts,
  State,
  StepDetail,
  StepHandler,
  SwapContext,
  SwapHandler,
} from "./types.ts";

/** Theme when neither `RunOpts.theme` nor the frontmatter sets one. */
export const DEFAULT_THEME = "mocha";

const STYLE_ID = "glide-style";

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) {
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = [hljsCss, themesCss, slideCss].join("\n");
  document.head.appendChild(style);
}

/** Set `--glide-duration` in seconds, rounded to ms so float noise (0.30000000000000004) stays out. */
function setDuration(glideEl: HTMLElement, seconds: number): void {
  glideEl.style.setProperty("--glide-duration", `${seconds > 0 ? Number(seconds.toFixed(3)) : 0}s`);
}

/**
 * Parse `md` and show it as a deck in `opts.root`.
 *
 * @param md Markdown source, with frontmatter.
 * @param opts Options. They beat the frontmatter.
 * @example
 * ```js
 * import { run } from "@fand/glide";
 *
 * const md = await (await fetch("./slide.md")).text();
 * const glide = run(md, { theme: "mocha", baseUrl: "./" });
 * await glide.ready;
 * glide.on("change", ({ from, to }) => console.log(from, "->", to));
 * ```
 */
export function run(md: string, opts: RunOpts = {}): Glide {
  const { meta, slides, stepDefaults } = parse(md);
  const root = opts.root ?? document.body;
  const base = new URL(opts.baseUrl ?? "./", document.baseURI);
  const useHash = opts.hash ?? true;
  const deckTheme = opts.theme ?? meta.theme ?? DEFAULT_THEME;

  injectStyle();
  if (meta.title && !document.title) {
    document.title = meta.title;
  }
  if (meta.lang) {
    document.documentElement.lang = meta.lang;
  }

  let cssLink: HTMLLinkElement | null = null;
  if (meta.css) {
    cssLink = el("link", { rel: "stylesheet", href: new URL(meta.css, base).href });
    document.head.appendChild(cssLink);
  }

  const render = createRenderer(meta, slides, base, deckTheme);
  const printArgs: PrintArgs = { meta, slides, stepDefaults, root, deckTheme, cssLink, render };
  const print = opts.print ?? new URLSearchParams(location.search).has("print");
  const ready = createReady();
  if (print) {
    const { glide, viewReady } = runPrint(printArgs, ready);
    ready.when(glide.el, [viewReady, runDeckScripts(glide, meta.scripts, base)]);
    return glide;
  }

  const state: State = { current: -1, step: 0, mounted: null, mountedIndex: -1, destroyed: false };
  let swap: SwapHandler | null = null;
  let stepHandler: StepHandler | null = null;
  let plainDom: ((index: number) => boolean) | null = null;
  const events = createEmitter<GlideEvents>();
  /** The slide of the last `change` (the start slide before the first one). */
  let lastChanged = -1;
  /** Bumped by each slide change, so a stale swap can tell a newer one started. */
  let goSeq = 0;

  // DOM: the stage for GPU-captured slides, a layer for plain-DOM slides, the overlay.
  const embed = opts.embed ?? new URLSearchParams(location.search).has("embed");
  const glideEl = el("div", { id: "glide", class: `theme-${deckTheme}` });
  glideEl.classList.toggle("embed", embed);
  // Set from the start, so `var(--glide-duration)` needs no fallback.
  setDuration(glideEl, 0);
  const stage = el("div", { id: "stage" });
  const domLayer = el("div", { id: "stage-dom" });
  const fullscreen = () => toggleFullscreen(glideEl);
  const overlay = createOverlay({
    glideEl,
    slides,
    render,
    hasHeader: meta.header.length > 0,
    deckTheme,
    embed,
    seekBar: opts.seekBar ?? meta.seekBar ?? true,
    prev: () => prev(),
    next: () => next(),
    toggleFullscreen: fullscreen,
    seek: (to) => {
      if (to !== state.current) {
        go(to, 0, true);
      }
    },
  });
  glideEl.append(stage, domLayer, overlay.el, overlay.help);
  root.appendChild(glideEl);

  const mounts = createMounts(state, () => glide);

  const preloaded = new Set<string>();
  function preload(i: number): void {
    for (const src of render.images(i)) {
      if (!preloaded.has(src)) {
        preloaded.add(src);
        new Image().src = src;
      }
    }
  }

  /** The overlay follows the current slide's theme once its swap has finished. */
  function applyOverlayTheme(): void {
    overlay.setTheme(slides[state.current]?.theme ?? deckTheme);
  }

  /** Mount slide `i` with the deck's current `step` shown. */
  function mountSlide(i: number): HTMLElement {
    const section = render.buildSection(i);
    const els = stepElements(section);
    stepNumbers(els.map((e) => e.getAttribute("data-step"))).forEach((n, k) => {
      els[k].toggleAttribute("data-step-shown", n <= state.step);
    });
    if (state.mounted) {
      unmountScripts(state.mounted);
    }
    const inDom = plainDom?.(i) ?? false;
    (inDom ? domLayer : stage).replaceChildren(section);
    (inDom ? stage : domLayer).replaceChildren();
    domLayer.classList.toggle("active", inDom);
    state.mounted = section;
    state.mountedIndex = i;
    // Before `mountScripts`: classic scripts run inside it.
    void mountScripts(section, mounts.onMount(section, i));
    fitCode(section);
    for (const img of section.querySelectorAll("img")) {
      if (!img.complete) {
        img.addEventListener("load", () => fitCode(section), { once: true });
      }
    }
    overlay.showSlide(i);
    preload(nextShown(i, 1));
    preload(nextShown(i, -1));
    return section;
  }

  function writeHash(): void {
    overlay.syncOpenLink(state.current, state.step);
    if (useHash) {
      history.replaceState(null, "", formatHash(state.current, state.step));
    }
  }

  /** Show `to` steps on the current slide. */
  function setStep(to: number): void {
    const from = state.step;
    to = Math.max(0, Math.min(render.steps(state.current), Math.trunc(to)));
    if (to === from) {
      return;
    }
    state.step = to;
    writeHash();

    const slide = state.current;
    const direction: Direction = to > from ? 1 : -1;
    // Null while the slide's swap has not mounted it yet; the mount shows `step` then.
    const section = state.mountedIndex === slide ? state.mounted : null;
    let els: HTMLElement[] = [];
    let numbers: number[] = [];
    if (section) {
      const all = stepElements(section);
      const allNumbers = stepNumbers(all.map((e) => e.getAttribute("data-step")));
      const changed = changedSteps(allNumbers, from, to);
      els = changed.map((k) => all[k]);
      numbers = changed.map((k) => allNumbers[k]);
    }
    const apply = () => {
      if (section && state.mounted === section) {
        els.forEach((e, k) => e.toggleAttribute("data-step-shown", numbers[k] <= state.step));
      }
    };
    const detail: StepDetail = { slide, from, to, direction };
    const handler = stepHandler;
    if (handler && section) {
      (async () => handler({ ...detail, els, apply }))().catch((e) => {
        console.error(e);
        apply();
      });
    } else {
      apply();
    }
    events.emit("step", detail);
  }

  /**
   * Fire `change` once slide `to` is the only one shown. Call it only for the
   * latest navigation. `from` is the slide of the last `change`, so after
   * A → B → A fast it equals `to`: the event still fires, to close the
   * `transition` events since then.
   */
  function settle(to: number, direction: Direction): void {
    const from = lastChanged;
    lastChanged = to;
    // No newer swap is running (this is the latest navigation), so nothing it set is lost.
    setDuration(glideEl, 0);
    events.emit("change", { from, to, direction: to === from ? direction : to > from ? 1 : -1, step: state.step });
  }

  /** Go to slide `index` with `startStep` steps shown (clamped to its count). */
  function go(index: number, startStep: number, cut = false): void {
    if (slides.length === 0) {
      return;
    }
    const to = Math.max(0, Math.min(slides.length - 1, Math.trunc(index)));
    if (to === state.current) {
      setStep(startStep);
      return;
    }
    const from = state.current;
    const id = ++goSeq;
    state.current = to;
    state.step = Math.max(0, Math.min(render.steps(to), Math.trunc(startStep)));
    writeHash();
    overlay.syncSeek(to);

    if (from < 0) {
      mountSlide(to);
      applyOverlayTheme();
      lastChanged = to;
      return;
    }

    const direction: Direction = to > from ? 1 : -1;
    const ctx: SwapContext = {
      from,
      to,
      direction,
      stage,
      current: state.mounted,
      mount: (duration = 0) => {
        if (state.current !== to) {
          return state.mounted as HTMLElement;
        }
        // A stale swap that still lands on `to` (A → B → A → B) leaves the
        // variable to the latest one, which may already be animating or settled.
        if (id === goSeq) {
          setDuration(glideEl, duration);
        }
        return mountSlide(to);
      },
      cut,
    };
    const handler = swap;
    if (handler) {
      (async () => handler(ctx))()
        .catch((e) => {
          console.error(e);
          ctx.mount();
        })
        .finally(() => {
          // A stale swap ending early must not repaint the overlay mid-transition.
          // `current === to` is not enough: A → B → A → B leaves an old B swap behind.
          if (id === goSeq) {
            applyOverlayTheme();
            settle(to, direction);
          }
        });
    } else {
      ctx.mount();
      applyOverlayTheme();
      settle(to, direction);
    }
  }

  const goto = (index: number) => go(index, 0);

  /** The first slide after `i` in `dir` without `<!-- hide -->`, or -1. */
  function nextShown(i: number, dir: Direction): number {
    for (let j = i + dir; j >= 0 && j < slides.length; j += dir) {
      if (!slides[j].hidden) {
        return j;
      }
    }
    return -1;
  }

  // All hidden: fall back to the first / last slide.
  const firstShown = () => Math.max(0, nextShown(-1, 1));
  const lastShown = () => {
    const i = nextShown(slides.length, -1);
    return i < 0 ? slides.length - 1 : i;
  };

  function next(): void {
    if (state.step < render.steps(state.current)) {
      setStep(state.step + 1);
    } else {
      const to = nextShown(state.current, 1);
      if (to >= 0) {
        go(to, 0);
      }
    }
  }

  function prev(): void {
    if (state.step > 0) {
      setStep(state.step - 1);
    } else {
      const to = nextShown(state.current, -1);
      if (to >= 0) {
        go(to, Infinity);
      }
    }
  }

  function onHashChange(): void {
    const h = parseHash(location.hash);
    if (h) {
      go(h.slide, h.step);
    }
  }

  const detachPrint = attachPrintShortcut(printArgs);
  const detachInput = attachInput(glideEl, state, {
    next,
    prev,
    first: () => goto(firstShown()),
    last: () => goto(lastShown()),
    toggleFullscreen: fullscreen,
    get helpOpen() {
      return overlay.helpOpen;
    },
    toggleHelp: overlay.toggleHelp,
  });
  if (useHash) {
    window.addEventListener("hashchange", onHashChange);
  }

  let transitions: Transitions | null = null;
  let stopLazyStart = () => {};

  const glide: Glide = {
    ready: ready.promise,
    waitFor: ready.add,
    meta,
    slides,
    stepDefaults,
    el: glideEl,
    stage,
    print: false,
    embed,
    on: events.on,
    get current() {
      return state.current;
    },
    get currentSlide() {
      return state.mounted;
    },
    get step() {
      return state.step;
    },
    get steps() {
      return render.steps(state.current);
    },
    get length() {
      return slides.length;
    },
    next,
    prev,
    goto,
    setSwapHandler(fn) {
      swap = fn;
    },
    setStepHandler(fn) {
      stepHandler = fn;
    },
    setPlainDom(fn) {
      plainDom = fn;
    },
    domLayer,
    mount: mounts.register,
    destroy() {
      state.destroyed = true;
      events.clear();
      ready.abort();
      delete document.documentElement.dataset.glideReady;
      if (state.mounted) {
        unmountScripts(state.mounted);
      }
      mounts.clear();
      transitions?.destroy();
      detachPrint();
      detachInput();
      window.removeEventListener("hashchange", onHashChange);
      overlay.destroy();
      stopLazyStart();
      glideEl.remove();
      cssLink?.remove();
    },
  };

  // After `glide`: the first slide's inline scripts run inside `go()`.
  const startAt = useHash ? parseHash(location.hash) : null;
  go(startAt?.slide ?? firstShown(), startAt?.step ?? 0);
  // Only the slide on screen: the others are not in the DOM yet.
  const firstMedia = state.mounted ? mediaReady(state.mounted) : null;

  // On file:// every image is cross-origin, so HTML-in-Canvas captures drop them.
  const fileUrl = location.protocol === "file:";
  if (fileUrl && opts.transitions !== false) {
    console.info("glide: transitions are off on file://. Serve the folder over http to use them.");
  }
  // Embed: a page may hold many decks, and browsers cap WebGL contexts (~16),
  // so start the GPU stage only on the first hover or input.
  let gpuReady: Promise<unknown> | undefined;
  const startTransitions = (): Promise<unknown> | undefined => {
    stopLazyStart();
    if (state.destroyed) {
      return;
    }
    return attachTransitions(glide, events.emit, customTransitions(opts.shaders)).then(
      (t) => {
        if (state.destroyed) {
          t.destroy();
        } else {
          transitions = t;
        }
      },
      (e) => console.error("glide: transitions disabled:", e),
    );
  };
  if ((opts.transitions ?? true) && !fileUrl) {
    if (embed) {
      const START_EVENTS = ["pointerover", "pointerdown", "keydown", "focus"] as const;
      for (const t of START_EVENTS) {
        window.addEventListener(t, startTransitions, { capture: true });
      }
      stopLazyStart = () => {
        for (const t of START_EVENTS) {
          window.removeEventListener(t, startTransitions, { capture: true });
        }
      };
    } else {
      // Embed starts the stage on first input, so ready does not wait for it there.
      gpuReady = startTransitions();
    }
  }

  ready.when(glideEl, [
    stylesheetReady(cssLink),
    firstMedia,
    runDeckScripts(glide, meta.scripts, base),
    gpuReady,
  ]);
  return glide;
}
