import type { TransitionEase } from "@vfx-js/core";
import type { ParsedDeck } from "./parse.ts";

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

export type MountFn = (el: Element, ctx: MountContext) => void | (() => void) | Promise<void | (() => void)>;

/**
 * A deck script module's default export. The returned function runs on
 * `glide.destroy()`. If it returns a promise, the next script and `glide.ready`
 * wait for it.
 */
export type GlideScript = (glide: Glide) => void | (() => void) | Promise<void | (() => void)>;

/** The live deck's state, shared by its parts. Not public. */
export type State = {
  /** Slide index (-1 before the first `go`). */
  current: number;
  /** Steps shown on `current`. */
  step: number;
  /** The mounted `<section>`. Lags `current` until a swap mounts the new slide. */
  mounted: HTMLElement | null;
  mountedIndex: number;
  destroyed: boolean;
};
