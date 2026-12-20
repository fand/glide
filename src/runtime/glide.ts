import { isHicCanvas, type TransitionEase } from "@vfx-js/core";
import { createEmitter } from "./events.ts";
import { parse, type ParsedDeck, type Slide, type StepDefaults } from "./parse.ts";
import slideCss from "./slide.css?inline";
import themesCss from "./themes.css?inline";
import hljsCss from "highlight.js/styles/github-dark.css?inline";
import { attachTransitions, type Transitions } from "./stage.ts";
import { customTransitions } from "./transitions/custom.ts";
import { addCleanup, mountScripts, unmountScripts } from "./scripts.ts";
import { DEFAULT_PRINT_SIZE, type Frontmatter } from "./frontmatter.ts";
import { changedSteps, formatHash, parseHash, stepCount, stepNumbers } from "./steps.ts";
import { createReady, mediaReady, stylesheetReady, type ReadyState } from "./ready.ts";

/** Theme when neither `RunOpts.theme` nor the frontmatter sets one. */
export const DEFAULT_THEME = "mocha";

/** Options for `run()`. */
export type RunOpts = {
  /** Element to mount into. Default: `document.body`. */
  root?: HTMLElement;
  /** Theme name. Beats the frontmatter `theme`. */
  theme?: string;
  /** Base URL for relative image/video/css paths in the markdown. Default: the page URL. */
  baseUrl?: string;
  /** Sync the slide number with `location.hash`. Default: true. */
  hash?: boolean;
  /** Run WebGL transitions. Default: true. */
  transitions?: boolean;
  /**
   * Custom transitions for this deck: name -> GLSL body defining
   * `vec4 transition(vec2 uv, float t)`. They shadow built-ins of the same name.
   */
  shaders?: Record<string, string>;
  /**
   * Print mode: stack every slide as a page for printing / PDF export.
   * No transitions, input handlers or slide scripts. Default: true if the
   * URL has `?print`.
   */
  print?: boolean;
  /**
   * Embed mode, for an iframe in another page: a control bar (prev / next,
   * fullscreen, open in a new tab), and the GPU stage starts on the first
   * hover or input. Default: true if the URL has `?embed`.
   */
  embed?: boolean;
  /**
   * Seek bar: click the page counter to show a slider that jumps between
   * slides. Default: the `seekBar` frontmatter key, else true.
   */
  seekBar?: boolean;
};

/** 1 = forward, -1 = back. */
export type Direction = 1 | -1;

/** What a `SwapHandler` gets for each slide change. */
export type SwapContext = {
  /** Slide index the deck leaves. */
  from: number;
  /** Slide index the deck goes to. */
  to: number;
  /** 1 = forward, -1 = back. */
  direction: Direction;
  /** The element that holds the mounted slide. */
  stage: HTMLElement;
  /** The section showing now (slide `from`). */
  current: HTMLElement | null;
  /**
   * Replace the stage content with slide `to` and return its section.
   * Does nothing (returns the mounted section) if another navigation already
   * moved past `to`.
   * `duration` (seconds) goes to `--glide-duration` on `#glide` right before
   * the insert, so CSS that reacts to the new slide can match the
   * transition. Pass the duration that will really play; 0 for a cut.
   */
  mount: (duration?: number) => HTMLElement;
  /** Skip the transition (seek bar drag). */
  cut?: boolean;
};

/**
 * Replaces the old slide with the new one. The default calls `mount()` right away.
 * A transition can snapshot `ctx.current` first, then call `mount()` and animate.
 * Resolve the returned promise when the animation ends: the overlay (header,
 * page counter) switches to the new slide's theme then.
 */
export type SwapHandler = (ctx: SwapContext) => void | Promise<void>;

/** Detail of the `change` event. */
export type ChangeDetail = {
  /** Slide index of the last `change` (the start slide before the first one). */
  from: number;
  /** Slide index now shown. */
  to: number;
  /** 1 = forward, -1 = back. */
  direction: Direction;
  /**
   * `glide.step` when `change` fires. A slide starts with all steps after
   * `prev()`, else 0 (or the hash's `.S`); steps taken during the transition count.
   */
  step: number;
};

/** Detail of the `step` event. */
export type StepDetail = {
  /** Slide index. */
  slide: number;
  /** Steps shown before. */
  from: number;
  /** Steps shown now. */
  to: number;
  /** 1 = forward, -1 = back. */
  direction: Direction;
};

/** Detail of the `transition` event. */
export type TransitionDetail = {
  /** Slide index the deck leaves. */
  from: number;
  /** Slide index the deck goes to. */
  to: number;
  /** 1 = forward, -1 = back. */
  direction: Direction;
  /** Registered name after aliases and `transitionDefs`, e.g. `swipe`. */
  name: string;
  /** Seconds. */
  duration: number;
  /** `"smoothstep"`, `"linear"`, or a function from 0..1 progress to `t` (set by a custom class). */
  ease: TransitionEase;
  /** True when the transition plays backwards (back with no `back` transition). */
  reverse: boolean;
};

/** Event names for `glide.on()`, with the detail each one passes. */
export type GlideEvents = {
  /** The animation of a slide change starts. Not on a cut. */
  transition: TransitionDetail;
  /** The new slide is the only one shown: when the transition ends, or right away on a cut. */
  change: ChangeDetail;
  /** A step shows or hides. */
  step: StepDetail;
};

/** What a `StepHandler` gets for each step change. */
export type StepContext = StepDetail & {
  /** `data-step` elements that show (forward) or hide (back) in this change. */
  els: HTMLElement[];
  /**
   * Show / hide `els` in the DOM. Safe to call more than once. Does nothing
   * once the slide is unmounted. It follows the deck's step at call time, so a
   * late call after more steps never shows a step the deck has gone back from.
   */
  apply: () => void;
};

/**
 * Shows or hides the elements of a step change. The default calls `apply()`
 * right away. `glide.step` has already changed when this runs.
 */
export type StepHandler = (ctx: StepContext) => void | Promise<void>;

/** What `glide.mount()` passes to its function with each element. */
export type MountContext = {
  /** The `<section>` the element is in. */
  slide: HTMLElement;
  /** Its slide number, for `glide.slides[index]`. */
  index: number;
};

type MountFn = (el: Element, ctx: MountContext) => void | (() => void) | Promise<void | (() => void)>;

/**
 * The deck object. `run()` returns it. In a page built by the CLI it is
 * `window.glide`, and slide scripts get their own `glide`.
 */
export type Glide = ParsedDeck & {
  /**
   * Resolves once the first screen is complete: the deck css, fonts, the media
   * of the first slide (every slide in print mode), the deck scripts (including
   * the promises their default exports return) and the GPU stage. Then
   * `#glide[data-ready]` and `<html data-glide-ready="1">` are set.
   * Rejects with an AbortError if the deck is destroyed first.
   */
  readonly ready: Promise<void>;
  /**
   * Hold `ready` until `promise` settles, for work glide cannot see (an effect
   * drawn after the deck scripts ran). A rejection counts as settled. Does
   * nothing once the deck is ready or destroyed.
   *
   * @example
   * ```js
   * glide.mount("canvas.scene", (canvas) => {
   *   glide.waitFor(drawScene(canvas));
   * });
   * ```
   */
  waitFor(promise: Promise<unknown>): void;
  /**
   * Listen for a deck event. Returns a function that removes the listener.
   * The first slide fires nothing (use `ready`). In print mode nothing fires.
   *
   * @example
   * ```js
   * const off = glide.on("transition", ({ to, duration }) => {
   *   console.log(`to slide ${to} in ${duration}s`);
   * });
   * off(); // stop listening
   * ```
   */
  on<K extends keyof GlideEvents>(name: K, fn: (detail: GlideEvents[K]) => void): () => void;
  /** Index of the current slide, from 0. */
  readonly current: number;
  /**
   * The mounted `<section>` of the current slide, never a clone. Inside
   * `transition` and `change` it is the new slide. Right after `current`
   * changes it can still be the old one, until the swap mounts the new slide.
   * Null in print mode.
   */
  readonly currentSlide: HTMLElement | null;
  /** Steps shown on the current slide (0 = only non-step content). */
  readonly step: number;
  /** Step count of the current slide. */
  readonly steps: number;
  /** Slide count. */
  readonly length: number;
  /** The deck element, `#glide`. */
  readonly el: HTMLElement;
  /** The element that holds the mounted slide. */
  readonly stage: HTMLElement;
  /** True in print mode (`?print`): every slide is shown, navigation does nothing. */
  readonly print: boolean;
  /** True in embed mode (`?embed`). */
  readonly embed: boolean;
  /** Show the next step, or go to the next slide. Skips hidden slides. */
  next(): void;
  /** Hide the last step, or go to the previous slide with all its steps. Skips hidden slides. */
  prev(): void;
  /** Go to slide `index` (from 0, clamped to the deck), with no steps shown. */
  goto(index: number): void;
  /** Replace how slides swap (the transition layer uses it). `null` restores the default. */
  setSwapHandler(fn: SwapHandler | null): void;
  /** Replace how steps show and hide. `null` restores the default. */
  setStepHandler(fn: StepHandler | null): void;
  /**
   * Choose which slides mount outside the GPU stage, as plain DOM above it
   * (used by the transition layer for content it cannot capture).
   */
  setPlainDom(fn: ((index: number) => boolean) | null): void;
  /** The layer that holds plain-DOM slides. */
  readonly domLayer: HTMLElement;
  /**
   * Call `fn` for each element matching `selector` in a slide (the
   * `<section>` itself included) each time the slide mounts, and on the slide
   * mounted now. The function `fn` returns runs when that slide unmounts.
   * Returns a function that removes the registration and runs the cleanups of
   * the elements mounted now. In a slide's inline script, `glide.mount` is
   * for that mount of that slide only. Does nothing in print mode.
   *
   * @example
   * ```js
   * glide.mount("video.autoplay", (video) => {
   *   video.play();
   *   return () => video.pause();
   * });
   * ```
   */
  mount<E extends Element = HTMLElement>(
    selector: string,
    fn: (el: E, ctx: MountContext) => void | (() => void) | Promise<void | (() => void)>,
  ): () => void;
  /** Remove the deck from the page, with its listeners, mounts and deck scripts' cleanups. */
  destroy(): void;
};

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

function isAbsoluteUrl(s: string): boolean {
  return /^([a-z][\w+.-]*:|\/\/|\/|#)/i.test(s);
}

/**
 * Resolve relative URLs against `base`, collect image URLs for preload, and
 * the `data-step` values in document order.
 */
function resolveMedia(
  html: string,
  base: URL,
): { html: string; images: string[]; steps: (string | null)[] } {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const images: string[] = [];
  for (const el of tpl.content.querySelectorAll<HTMLElement>(
    "img[src], video[src], video[poster], audio[src], source[src], track[src], script[src], iframe[src], link[href], embed[src], object[data]",
  )) {
    for (const attr of ["src", "poster", "href", "data"]) {
      const v = el.getAttribute(attr);
      if (v === null) {
        continue;
      }
      const url = isAbsoluteUrl(v) ? v : new URL(v, base).href;
      el.setAttribute(attr, url);
      if (el.tagName === "IMG" && attr === "src") {
        images.push(url);
      }
    }
  }
  const steps = [...tpl.content.querySelectorAll("[data-step]")].map((e) => e.getAttribute("data-step"));
  return { html: tpl.innerHTML, images, steps };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    e.setAttribute(k, v);
  }
  return e;
}

const MIN_CODE_SCALE = 0.6;

/**
 * Shrink code blocks (down to MIN_CODE_SCALE) until the slide fits.
 * Whatever still overflows can be scrolled with ↓/↑.
 */
function fitCode(section: HTMLElement): void {
  if (!section.querySelector("pre")) {
    return;
  }
  let scale = 1;
  section.style.removeProperty("--code-scale");
  while (section.scrollHeight > section.clientHeight + 1 && scale > MIN_CODE_SCALE) {
    scale = Math.max(MIN_CODE_SCALE, scale - 0.05);
    section.style.setProperty("--code-scale", String(scale));
  }
}

const HELP_HTML = `<div class="panel">
<h2>Keys</h2>
<dl>
<dt>→ l Space PageDown</dt><dd>Next step or slide</dd>
<dt>← h PageUp</dt><dd>Previous step or slide</dd>
<dt>Home / End</dt><dd>First / last slide</dd>
<dt>↓ j / ↑ k</dt><dd>Scroll a tall slide</dd>
<dt>f</dt><dd>Fullscreen</dd>
<dt>⌘P / Ctrl+P</dt><dd>Print all slides</dd>
<dt>?</dt><dd>This help</dd>
<dt>Esc</dt><dd>Leave a focused control, exit fullscreen</dd>
</dl>
<p>Click or tap the left / right side to go back / forward. Press any key to close.</p>
</div>`;

/** Clicks on these do not turn the page. */
const INTERACTIVE = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "summary",
  "details",
  "video",
  "audio",
  "canvas",
  "iframe",
  "embed",
  "object",
  "[contenteditable]",
  "[tabindex]",
  "[data-glide-interactive]",
].join(", ");

/** Minimum horizontal travel (CSS px) of a touch swipe. */
const SWIPE_MIN = 50;

/**
 * Whether a click or swipe at (x, y) on `t` belongs to the slide content.
 * The capture canvas that wraps the stage is not content. Without hit
 * testing every event lands on it, so look for content under the point.
 */
function isInteractive(t: EventTarget | null, x: number, y: number): boolean {
  if (!(t instanceof Element)) {
    return false;
  }
  if (isHicCanvas(t)) {
    for (const el of t.querySelectorAll(INTERACTIVE)) {
      for (const r of el.getClientRects()) {
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          return true;
        }
      }
    }
    return false;
  }
  const hit = t.closest(INTERACTIVE);
  return hit !== null && !isHicCanvas(hit);
}

/** Keys that these elements use themselves while focused. */
function keyBelongsToTarget(t: HTMLElement, key: string): boolean {
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) {
    return true;
  }
  if (t.closest("[data-glide-interactive]")) {
    return true;
  }
  // Space / Enter press a focused button, link or summary.
  if ((key === " " || key === "Enter") && t.closest("button, a, summary, [role=button]")) {
    return true;
  }
  return false;
}

function stepElements(section: HTMLElement): HTMLElement[] {
  return [...section.querySelectorAll<HTMLElement>("[data-step]")];
}

/**
 * Shrink the whole section with `transform: scale()` until it fits its page.
 * The box grows by 1/scale first, so the scaled result fills the page.
 */
function fitPage(section: HTMLElement, w: number, h: number): void {
  section.style.removeProperty("width");
  section.style.removeProperty("height");
  section.style.removeProperty("transform");
  fitCode(section);
  let scale = 1;
  for (let k = 0; k < 4 && section.scrollHeight > section.clientHeight + 1; k++) {
    scale *= section.clientHeight / section.scrollHeight;
    section.style.width = `${w / scale}px`;
    section.style.height = `${h / scale}px`;
    section.style.transform = `scale(${scale})`;
  }
}

type PrintArgs = {
  meta: Frontmatter;
  slides: Slide[];
  stepDefaults: StepDefaults;
  root: HTMLElement;
  deckTheme: string;
  cssLink: HTMLLinkElement | null;
  buildSection: (i: number) => HTMLElement;
  buildHeader: () => HTMLElement;
};

type PrintView = {
  el: HTMLElement;
  /** Resolves when images, fonts and the deck css have settled and pages are fitted. */
  ready: Promise<void>;
  destroy(): void;
};

/**
 * Mount every slide as one fixed-size page, stacked, into `a.root`.
 * While mounted, `html.glide-print` hides a live deck (#glide) in the same page.
 */
function mountPrintView(a: PrintArgs): PrintView {
  const { width: w, height: h } = a.meta.printSize ?? DEFAULT_PRINT_SIZE;
  // Same formula as `html { font-size }` in slide.css, but for the page size.
  const fontSize = Math.min(w * 0.022, h * 0.039);
  const html = document.documentElement;
  const scroll = { x: window.scrollX, y: window.scrollY };

  const style = el("style", { id: "glide-print-style" });
  style.textContent = `@page { size: ${w}px ${h}px; margin: 0; }
html.glide-print { font-size: ${fontSize}px; }
.print-page { width: ${w}px; height: ${h}px; }
.print-page .slide :is(img, video) { max-height: ${h * 0.6}px; }`;
  document.head.appendChild(style);
  html.classList.add("glide-print");

  const view = el("div", { id: "glide-print", class: `theme-${a.deckTheme}` });
  const sections: HTMLElement[] = [];
  a.slides.forEach((s, i) => {
    const page = el("div", { class: "print-page" });
    const section = a.buildSection(i);
    for (const e of stepElements(section)) {
      e.setAttribute("data-step-shown", "");
    }
    const overlay = el("div", { class: `print-overlay theme-${s.theme ?? a.deckTheme}` });
    if (a.meta.header.length > 0) {
      overlay.appendChild(a.buildHeader());
    }
    if (s.section) {
      const label = el("div", { class: "section-label" });
      label.textContent = s.section;
      overlay.appendChild(label);
    }
    const counter = el("div", { class: "counter" });
    counter.textContent = `${i + 1} / ${a.slides.length}`;
    overlay.appendChild(counter);
    page.append(section, overlay);
    view.appendChild(page);
    sections.push(section);
  });
  a.root.appendChild(view);

  const fitAll = () => sections.forEach((s) => fitPage(s, w, h));
  fitAll();

  const waits = [document.fonts.ready, mediaReady(view, { eager: true }), stylesheetReady(a.cssLink)];
  let destroyed = false;
  const ready = Promise.allSettled(waits).then(() => {
    if (!destroyed) {
      fitAll();
    }
  });

  return {
    el: view,
    ready,
    destroy() {
      destroyed = true;
      view.remove();
      style.remove();
      html.classList.remove("glide-print");
      window.scrollTo(scroll.x, scroll.y);
    },
  };
}

/** Print mode (`?print`): only the print view, no live deck. */
function runPrint(a: PrintArgs, ready: ReadyState): { glide: Glide; viewReady: Promise<void> } {
  const view = mountPrintView(a);

  const noop = () => {};
  const glide: Glide = {
    ready: ready.promise,
    waitFor: ready.add,
    meta: a.meta,
    slides: a.slides,
    stepDefaults: a.stepDefaults,
    el: view.el,
    stage: view.el,
    print: true,
    embed: false,
    current: 0,
    currentSlide: null,
    on: () => noop,
    // Print shows every step, but there is no step state to navigate.
    step: 0,
    steps: 0,
    length: a.slides.length,
    next: noop,
    prev: noop,
    goto: noop,
    setSwapHandler: noop,
    setStepHandler: noop,
    setPlainDom: noop,
    domLayer: el("div"),
    mount: () => noop,
    destroy() {
      ready.abort();
      view.destroy();
      a.cssLink?.remove();
      delete document.documentElement.dataset.glideReady;
    },
  };
  return { glide, viewReady: view.ready };
}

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

  const rendered = slides.map((s) => {
    const head = s.htmlHead === undefined ? null : resolveMedia(s.htmlHead, base);
    const left = resolveMedia(s.html, base);
    const right = s.htmlRight === undefined ? null : resolveMedia(s.htmlRight, base);
    return {
      htmlHead: head?.html,
      html: left.html,
      htmlRight: right?.html,
      images: [...(head?.images ?? []), ...left.images, ...(right?.images ?? [])],
      // Head, then left column, as in the built section.
      steps: stepCount(
        stepNumbers([...(head?.steps ?? []), ...left.steps, ...(right?.steps ?? [])]),
      ),
    };
  });

  function buildSection(i: number): HTMLElement {
    const s: Slide = slides[i];
    const r = rendered[i];
    const theme = s.theme ?? deckTheme;
    const section = el("section", {
      class: `slide layout-${s.layout} theme-${theme}`,
      "data-index": String(i),
    });
    if (s.section !== undefined) {
      section.dataset.section = s.section;
    }
    // The parser splits on whitespace, so every name is one `classList` accepts.
    section.classList.add(...s.classes);
    if (r.htmlRight !== undefined) {
      const l = el("div", { class: "col" });
      const rr = el("div", { class: "col" });
      l.innerHTML = r.html;
      rr.innerHTML = r.htmlRight;
      if (r.htmlHead !== undefined) {
        const h = el("div", { class: "col-head" });
        h.innerHTML = r.htmlHead;
        section.append(h);
      }
      section.append(l, rr);
    } else {
      section.innerHTML = r.html;
    }
    return section;
  }

  function buildHeader(): HTMLElement {
    const header = el("div", { class: "header" });
    for (const item of meta.header) {
      const node = item.url
        ? el("a", { href: item.url, target: "_blank", rel: "noopener" })
        : el("span");
      node.textContent = item.text;
      header.appendChild(node);
    }
    return header;
  }

  const printArgs: PrintArgs = { meta, slides, stepDefaults, root, deckTheme, cssLink, buildSection, buildHeader };
  const print = opts.print ?? new URLSearchParams(location.search).has("print");
  const ready = createReady();
  if (print) {
    const { glide, viewReady } = runPrint(printArgs, ready);
    ready.when(glide.el, [viewReady, runDeckScripts(glide, meta.scripts, base)]);
    return glide;
  }

  const embed = opts.embed ?? new URLSearchParams(location.search).has("embed");
  const glideEl = el("div", { id: "glide", class: `theme-${deckTheme}` });
  glideEl.classList.toggle("embed", embed);
  // Set from the start, so `var(--glide-duration)` needs no fallback.
  setDuration(glideEl, 0);
  const stage = el("div", { id: "stage" });
  const domLayer = el("div", { id: "stage-dom" });
  const overlay = el("div", { id: "overlay", class: `theme-${deckTheme}` });
  /** Slides the seek bar can reach: all but `<!-- hide -->` ones. */
  const seekable = slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  const useSeek = (opts.seekBar ?? meta.seekBar ?? true) && seekable.length > 1;
  const counter: HTMLElement = useSeek
    ? el("button", { type: "button", class: "counter", title: "Seek", "aria-expanded": "false" })
    : el("div", { class: "counter" });
  const seekBar = useSeek
    ? el("input", {
        type: "range",
        class: "seek-bar",
        min: "0",
        max: String(seekable.length - 1),
        step: "1",
        "aria-label": "Seek slide",
      })
    : null;
  const sectionLabel = el("div", { class: "section-label" });

  if (meta.header.length > 0) {
    overlay.appendChild(buildHeader());
  }
  let openLink: HTMLAnchorElement | null = null;
  if (embed) {
    const bar = el("div", { class: "embed-bar" });
    const button = (label: string, text: string, onClick: () => void) => {
      const b = el("button", { type: "button", "aria-label": label, title: label });
      b.textContent = text;
      b.addEventListener("click", onClick);
      return b;
    };
    bar.append(button("Previous", "‹", () => prev()), counter, button("Next", "›", () => next()));
    if (document.fullscreenEnabled) {
      bar.append(button("Fullscreen", "⛶", () => toggleFullscreen()));
    }
    openLink = el("a", { target: "_blank", rel: "noopener", "aria-label": "Open in a new tab", title: "Open in a new tab" });
    openLink.textContent = "↗";
    bar.append(openLink);
    overlay.append(sectionLabel, bar);
  } else {
    overlay.append(sectionLabel, counter);
  }
  if (seekBar) {
    overlay.insertBefore(seekBar, sectionLabel.nextSibling);
  }
  const help = el("div", { id: "glide-help", role: "dialog", "aria-label": "Keyboard shortcuts" });
  help.innerHTML = HELP_HTML;
  help.hidden = true;
  glideEl.append(stage, domLayer, overlay, help);
  root.appendChild(glideEl);

  const preloaded = new Set<string>();
  function preload(i: number): void {
    for (const src of rendered[i]?.images ?? []) {
      if (!preloaded.has(src)) {
        preloaded.add(src);
        new Image().src = src;
      }
    }
  }

  let current = -1;
  /** Steps shown on `current`. */
  let step = 0;
  let mounted: HTMLElement | null = null;
  let mountedIndex = -1;
  let swap: SwapHandler | null = null;
  let stepHandler: StepHandler | null = null;
  let plainDom: ((index: number) => boolean) | null = null;
  const events = createEmitter<GlideEvents>();
  /** The slide of the last `change` (the start slide before the first one). */
  let lastChanged = -1;
  /** Bumped by each slide change, so a stale swap can tell a newer one started. */
  let goSeq = 0;
  /** Deck-wide `mount()` registrations; `live` holds the cleanups of the mounted slide. */
  const mounts = new Set<{ selector: string; fn: MountFn; live: Set<() => void> }>();
  /** Scope ids this deck made, so `destroy()` can drop them. */
  const scopeIds = new Set<number>();

  /**
   * Call `fn` on the matches in `section`, if it is still the mounted slide.
   * Each cleanup goes to `live` and to the section's unmount list, and runs once.
   */
  function mountIn(section: HTMLElement, index: number, selector: string, fn: MountFn, live: Set<() => void>): void {
    if (section !== mounted || destroyed) {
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
      if (section !== mounted || destroyed) {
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

  /** Run the cleanups in `live` (each removes itself). */
  const runLive = (live: Set<() => void>) => {
    for (const fn of [...live]) {
      fn();
    }
  };

  /** A `glide` for the scripts of `section`: its `mount` is for this mount only. */
  function bindScope(section: HTMLElement, index: number): Glide {
    const bound = Object.create(glide) as Glide;
    bound.mount = (selector, fn) => {
      const live = new Set<() => void>();
      mountIn(section, index, selector, fn as MountFn, live);
      return () => runLive(live);
    };
    return bound;
  }

  /** The overlay follows the current slide's theme once its swap has finished. */
  function applyOverlayTheme(): void {
    overlay.className = `theme-${slides[current]?.theme ?? deckTheme}`;
    help.className = overlay.className;
  }

  /** Mount slide `i` with the deck's current `step` shown. */
  function mountSlide(i: number): HTMLElement {
    const section = buildSection(i);
    const els = stepElements(section);
    stepNumbers(els.map((e) => e.getAttribute("data-step"))).forEach((n, k) => {
      els[k].toggleAttribute("data-step-shown", n <= step);
    });
    if (mounted) {
      unmountScripts(mounted);
    }
    const inDom = plainDom?.(i) ?? false;
    (inDom ? domLayer : stage).replaceChildren(section);
    (inDom ? stage : domLayer).replaceChildren();
    domLayer.classList.toggle("active", inDom);
    mounted = section;
    mountedIndex = i;
    // Sync, so the slide is set up before its first capture.
    for (const m of [...mounts]) {
      mountIn(section, i, m.selector, m.fn, m.live);
    }
    // Before `mountScripts`: classic scripts run inside it.
    const scopeId = ++scopeSeq;
    scopes.set(scopeId, bindScope(section, i));
    scopeIds.add(scopeId);
    addCleanup(section, () => {
      if (scopeIds.has(scopeId)) {
        scopes.set(scopeId, deadScope);
      }
    });
    void mountScripts(section, scopeId);
    fitCode(section);
    for (const img of section.querySelectorAll("img")) {
      if (!img.complete) {
        img.addEventListener("load", () => fitCode(section), { once: true });
      }
    }
    counter.textContent = `${i + 1} / ${slides.length}`;
    // In the overlay, so the label does not go through the transition.
    const name = slides[i].section;
    sectionLabel.textContent = name ?? "";
    if (name === undefined) {
      delete glideEl.dataset.section;
    } else {
      glideEl.dataset.section = name;
    }
    preload(nextShown(i, 1));
    preload(nextShown(i, -1));
    return section;
  }

  /** Move the seek bar's thumb to the current slide (a hidden one: the shown slide before it). */
  function syncSeek(): void {
    if (!seekBar) {
      return;
    }
    let pos = 0;
    seekable.forEach((i, p) => {
      if (i <= current) {
        pos = p;
      }
    });
    seekBar.value = String(pos);
    seekBar.style.setProperty("--seek-progress", String(pos / (seekable.length - 1)));
    const name = slides[current]?.section;
    seekBar.setAttribute("aria-valuetext", `${current + 1} / ${slides.length}${name ? `, ${name}` : ""}`);
  }

  const seekOpen = () => glideEl.hasAttribute("data-seek-open");
  function toggleSeek(open = !seekOpen()): void {
    if (!seekBar || open === seekOpen()) {
      return;
    }
    glideEl.toggleAttribute("data-seek-open", open);
    counter.setAttribute("aria-expanded", String(open));
    if (open) {
      syncSeek();
      seekBar.focus({ preventScroll: true });
    } else if (document.activeElement === seekBar || document.activeElement === counter) {
      // Give the keys back to the deck; Space on the focused counter would reopen the bar.
      (document.activeElement as HTMLElement).blur();
    }
  }
  /** A click outside the open seek bar closes it and does not turn the page. */
  function onSeekOutside(e: MouseEvent): void {
    const t = e.target;
    if (!seekOpen() || (t instanceof Node && (seekBar?.contains(t) || counter.contains(t)))) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    toggleSeek(false);
  }
  /**
   * Where the bar goes, for the CSS: `--seek-right` is the distance from the
   * overlay's right edge to the counter's left edge (the whole control bar in
   * embed mode), `--seek-center` from its bottom edge to the counter's middle.
   */
  const seekAnchor = seekBar ? (counter.closest<HTMLElement>(".embed-bar") ?? counter) : null;
  function placeSeek(): void {
    if (!seekAnchor) {
      return;
    }
    const o = overlay.getBoundingClientRect();
    const a = seekAnchor.getBoundingClientRect();
    glideEl.style.setProperty("--seek-right", `${o.right - a.left}px`);
    glideEl.style.setProperty("--seek-center", `${o.bottom - (a.top + a.bottom) / 2}px`);
  }
  const seekResize = seekAnchor ? new ResizeObserver(placeSeek) : null;
  if (seekBar && seekAnchor) {
    seekResize?.observe(seekAnchor);
    seekResize?.observe(overlay);
    counter.addEventListener("click", () => toggleSeek());
    seekBar.addEventListener("input", () => {
      const to = seekable[Number(seekBar.value)];
      if (to !== undefined && to !== current) {
        go(to, 0, true);
      }
    });
    seekBar.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        toggleSeek(false);
      }
    });
    // Capture, so it runs before the deck's own click handler.
    window.addEventListener("click", onSeekOutside, true);
  }

  function scrollSlide(dir: 1 | -1): void {
    mounted?.scrollBy({ top: dir * mounted.clientHeight * 0.25 });
  }

  // Scroll by hand: native wheel scrolling does not reach children of an
  // HTML-in-Canvas wrapper.
  function onWheel(e: WheelEvent): void {
    if (!mounted || e.ctrlKey || e.deltaY === 0) {
      return;
    }
    // At the end (or no scroll at all), let the wheel go to the page, e.g. a blog around an iframe.
    const max = mounted.scrollHeight - mounted.clientHeight;
    if (e.deltaY < 0 ? mounted.scrollTop <= 0 : mounted.scrollTop >= max - 1) {
      return;
    }
    e.preventDefault();
    const line = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? mounted.clientHeight : 1;
    mounted.scrollBy({ top: e.deltaY * line });
  }

  function onResize(): void {
    if (mounted) {
      fitCode(mounted);
    }
  }

  /** The deck page without `?embed`, at the current slide and step. */
  function updateOpenLink(): void {
    if (!openLink) {
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete("embed");
    url.hash = formatHash(current, step);
    openLink.href = url.href;
  }

  function writeHash(): void {
    updateOpenLink();
    if (useHash) {
      history.replaceState(null, "", formatHash(current, step));
    }
  }

  const stepsOf = (i: number) => rendered[i]?.steps ?? 0;

  /** Show `to` steps on the current slide. */
  function setStep(to: number): void {
    const from = step;
    to = Math.max(0, Math.min(stepsOf(current), Math.trunc(to)));
    if (to === from) {
      return;
    }
    step = to;
    writeHash();

    const slide = current;
    const direction: Direction = to > from ? 1 : -1;
    // Null while the slide's swap has not mounted it yet; the mount shows `step` then.
    const section = mountedIndex === slide ? mounted : null;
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
      if (section && mounted === section) {
        els.forEach((e, k) => e.toggleAttribute("data-step-shown", numbers[k] <= step));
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
    events.emit("change", { from, to, direction: to === from ? direction : to > from ? 1 : -1, step });
  }

  /** Go to slide `index` with `startStep` steps shown (clamped to its count). */
  function go(index: number, startStep: number, cut = false): void {
    if (slides.length === 0) {
      return;
    }
    const to = Math.max(0, Math.min(slides.length - 1, Math.trunc(index)));
    if (to === current) {
      setStep(startStep);
      return;
    }
    const from = current;
    const id = ++goSeq;
    current = to;
    step = Math.max(0, Math.min(stepsOf(to), Math.trunc(startStep)));
    writeHash();
    syncSeek();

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
      current: mounted,
      mount: (duration = 0) => {
        if (current !== to) {
          return mounted as HTMLElement;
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

  // All hidden: fall back to the first / last slide.
  const firstShown = () => Math.max(0, nextShown(-1, 1));
  const lastShown = () => {
    const i = nextShown(slides.length, -1);
    return i < 0 ? slides.length - 1 : i;
  };

  /** The first slide after `i` in `dir` without `<!-- hide -->`, or -1. */
  function nextShown(i: number, dir: Direction): number {
    for (let j = i + dir; j >= 0 && j < slides.length; j += dir) {
      if (!slides[j].hidden) {
        return j;
      }
    }
    return -1;
  }

  function next(): void {
    if (step < stepsOf(current)) {
      setStep(step + 1);
    } else {
      const to = nextShown(current, 1);
      if (to >= 0) {
        go(to, 0);
      }
    }
  }

  function prev(): void {
    if (step > 0) {
      setStep(step - 1);
    } else {
      const to = nextShown(current, -1);
      if (to >= 0) {
        go(to, Infinity);
      }
    }
  }

  function toggleHelp(open = help.hidden): void {
    help.className = overlay.className;
    help.hidden = !open;
  }

  function toggleFullscreen(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void glideEl.requestFullscreen?.().catch((err: unknown) => {
        console.warn("glide: fullscreen failed:", err);
      });
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (!help.hidden) {
      // Any key closes the help; it must not turn the page.
      if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) {
        toggleHelp(false);
        e.preventDefault();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) {
      return;
    }
    // A script can dispatch a key event on `window` or `document`; those have no `closest()`.
    // `Element`, not `HTMLElement`: a focused SVG element counts too.
    const t = e.target instanceof Element ? (e.target as HTMLElement) : null;
    if (e.key === "Escape" && t && t !== document.body && glideEl.contains(t)) {
      // Leave a focused control so the arrow keys turn pages again.
      t.blur();
      return;
    }
    if (t && t !== document.body && keyBelongsToTarget(t, e.key)) {
      return;
    }
    switch (e.key) {
      case "ArrowRight":
      case "l":
      case " ":
      case "PageDown":
        next();
        break;
      case "ArrowLeft":
      case "h":
      case "PageUp":
        prev();
        break;
      case "Home":
        goto(firstShown());
        break;
      case "End":
        goto(lastShown());
        break;
      case "ArrowDown":
      case "j":
        scrollSlide(1);
        break;
      case "ArrowUp":
      case "k":
        scrollSlide(-1);
        break;
      case "f":
        toggleFullscreen();
        break;
      case "?":
        toggleHelp(true);
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  // A drag (text selection, slider) ends with a click; it must not turn the page.
  // Touch: a horizontal swipe turns the page; vertical moves scroll natively
  // (`touch-action: pan-y` on #glide).
  let down: { x: number; y: number; touch: boolean; target: EventTarget | null } | null = null;
  let swiped = false;
  function onPointerDown(e: PointerEvent): void {
    down = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch", target: e.target };
    swiped = false;
  }
  function onPointerUp(e: PointerEvent): void {
    if (!down?.touch || e.pointerType !== "touch" || isInteractive(down.target, down.x, down.y)) {
      return;
    }
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      if (dx < 0) {
        next();
      } else {
        prev();
      }
    }
  }
  function onPointerCancel(): void {
    down = null;
  }
  // Without hit testing, a vertical touch drag lands on the capture canvas,
  // which does not scroll; scroll the slide by hand.
  let touchY: number | null = null;
  function onTouchMove(e: TouchEvent): void {
    const y = e.touches[0]?.clientY;
    if (y === undefined || !mounted || !(e.target instanceof Element) || !isHicCanvas(e.target)) {
      return;
    }
    if (touchY !== null) {
      mounted.scrollBy({ top: touchY - y });
    }
    touchY = y;
  }
  function onTouchEnd(): void {
    touchY = null;
  }

  function onClick(e: MouseEvent): void {
    if (e.button !== 0 || swiped) {
      swiped = false;
      return;
    }
    const slop = down?.touch ? 10 : 6;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > slop) {
      return;
    }
    if (String(window.getSelection() ?? "") !== "") {
      return;
    }
    if (isInteractive(e.target, e.clientX, e.clientY)) {
      return;
    }
    const x = e.clientX / window.innerWidth;
    if (x < 0.4) {
      prev();
    } else if (x > 0.6) {
      next();
    }
  }

  function onHashChange(): void {
    const h = parseHash(location.hash);
    if (h) {
      go(h.slide, h.step);
    }
  }

  // Print all slides, not just the screen: swap in the print view while printing.
  // The live deck stays mounted (only hidden), so its slide, scripts and video keep their state.
  let printView: PrintView | null = null;
  function hidePrintView(): void {
    printView?.destroy();
    printView = null;
  }
  function onPrintKey(e: KeyboardEvent): void {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "p") {
      return;
    }
    e.preventDefault();
    if (printView) {
      // Already preparing or printing.
      return;
    }
    const view = mountPrintView(printArgs);
    printView = view;
    void view.ready.then(() => {
      if (printView === view) {
        window.print();
      }
    });
  }
  // File > Print from the menu: build the view right away. Images that have
  // not loaded yet may be missing.
  function onBeforePrint(): void {
    printView ??= mountPrintView(printArgs);
  }

  // Capture, so this runs before slide handlers and focused fields.
  window.addEventListener("keydown", onPrintKey, { capture: true });
  window.addEventListener("beforeprint", onBeforePrint);
  window.addEventListener("afterprint", hidePrintView);
  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  glideEl.addEventListener("pointerdown", onPointerDown);
  glideEl.addEventListener("pointerup", onPointerUp);
  glideEl.addEventListener("pointercancel", onPointerCancel);
  glideEl.addEventListener("touchmove", onTouchMove, { passive: true });
  glideEl.addEventListener("touchend", onTouchEnd);
  glideEl.addEventListener("touchcancel", onTouchEnd);
  glideEl.addEventListener("click", onClick);
  help.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleHelp(false);
  });
  glideEl.addEventListener("wheel", onWheel, { passive: false });
  if (useHash) {
    window.addEventListener("hashchange", onHashChange);
  }

  let transitions: Transitions | null = null;
  let destroyed = false;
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
      return current;
    },
    get currentSlide() {
      return mounted;
    },
    get step() {
      return step;
    },
    get steps() {
      return stepsOf(current);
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
    mount(selector, fn) {
      if (destroyed) {
        return () => {};
      }
      const m = { selector, fn: fn as MountFn, live: new Set<() => void>() };
      mounts.add(m);
      if (mounted) {
        mountIn(mounted, mountedIndex, selector, m.fn, m.live);
      }
      return () => {
        mounts.delete(m);
        runLive(m.live);
      };
    },
    destroy() {
      destroyed = true;
      events.clear();
      ready.abort();
      delete document.documentElement.dataset.glideReady;
      if (mounted) {
        unmountScripts(mounted);
      }
      mounts.clear();
      for (const id of scopeIds) {
        scopes.delete(id);
      }
      scopeIds.clear();
      transitions?.destroy();
      window.removeEventListener("keydown", onPrintKey, { capture: true });
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", hidePrintView);
      hidePrintView();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("click", onSeekOutside, true);
      seekResize?.disconnect();
      stopLazyStart();
      glideEl.remove();
      cssLink?.remove();
    },
  };

  /** The `glide` of a slide script whose slide is gone: `mount` does nothing. */
  const deadScope = Object.create(glide) as Glide;
  deadScope.mount = () => () => {};

  // After `glide`: the first slide's inline scripts run inside `go()`.
  const startAt = useHash ? parseHash(location.hash) : null;
  go(startAt?.slide ?? firstShown(), startAt?.step ?? 0);
  // Only the slide on screen: the others are not in the DOM yet.
  const firstMedia = mounted ? mediaReady(mounted) : null;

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
    if (destroyed) {
      return;
    }
    return attachTransitions(glide, events.emit, customTransitions(opts.shaders)).then(
      (t) => {
        if (destroyed) {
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

/**
 * A deck script module's default export. The returned function runs on
 * `glide.destroy()`. If it returns a promise, the next script and `glide.ready`
 * wait for it.
 */
export type GlideScript = (glide: Glide) => void | (() => void) | Promise<void | (() => void)>;

/**
 * Run the frontmatter `script` files once, in order, after the deck is in the DOM.
 * `.mjs` loads as a module; if its default export is a function, call it with the glide object.
 * Other files load as classic scripts.
 * Resolves once every script has run (or failed), or the deck is destroyed.
 */
function runDeckScripts(glide: Glide, srcs: string[], base: URL): Promise<void> {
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
