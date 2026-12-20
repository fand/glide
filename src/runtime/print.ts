import { DEFAULT_PRINT_SIZE, type Frontmatter } from "./frontmatter.ts";
import type { Slide, StepDefaults } from "./parse.ts";
import { mediaReady, stylesheetReady, type ReadyState } from "./ready.ts";
import { el, fitCode, stepElements, type Renderer } from "./render.ts";
import type { Glide } from "./types.ts";

export type PrintArgs = {
  meta: Frontmatter;
  slides: Slide[];
  stepDefaults: StepDefaults;
  root: HTMLElement;
  deckTheme: string;
  cssLink: HTMLLinkElement | null;
  render: Renderer;
};

type PrintView = {
  el: HTMLElement;
  /** Resolves when images, fonts and the deck css have settled and pages are fitted. */
  ready: Promise<void>;
  destroy(): void;
};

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
    const section = a.render.buildSection(i);
    for (const e of stepElements(section)) {
      e.setAttribute("data-step-shown", "");
    }
    const overlay = el("div", { class: `print-overlay theme-${s.theme ?? a.deckTheme}` });
    if (a.meta.header.length > 0) {
      overlay.appendChild(a.render.buildHeader());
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
export function runPrint(a: PrintArgs, ready: ReadyState): { glide: Glide; viewReady: Promise<void> } {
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

/**
 * Print all slides from a live deck, not just the screen: swap in the print
 * view while printing. The live deck stays mounted (only hidden), so its
 * slide, scripts and video keep their state. Returns a function that removes
 * the listeners and the view.
 */
export function attachPrintShortcut(a: PrintArgs): () => void {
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
    const view = mountPrintView(a);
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
    printView ??= mountPrintView(a);
  }

  // Capture, so this runs before slide handlers and focused fields.
  window.addEventListener("keydown", onPrintKey, { capture: true });
  window.addEventListener("beforeprint", onBeforePrint);
  window.addEventListener("afterprint", hidePrintView);
  return () => {
    window.removeEventListener("keydown", onPrintKey, { capture: true });
    window.removeEventListener("beforeprint", onBeforePrint);
    window.removeEventListener("afterprint", hidePrintView);
    hidePrintView();
  };
}
