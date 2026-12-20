import type { Frontmatter } from "./frontmatter.ts";
import type { Slide } from "./parse.ts";
import { stepCount, stepNumbers } from "./steps.ts";

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    e.setAttribute(k, v);
  }
  return e;
}

export function stepElements(section: HTMLElement): HTMLElement[] {
  return [...section.querySelectorAll<HTMLElement>("[data-step]")];
}

const MIN_CODE_SCALE = 0.6;

/**
 * Shrink code blocks (down to MIN_CODE_SCALE) until the slide fits.
 * Whatever still overflows can be scrolled with ↓/↑.
 */
export function fitCode(section: HTMLElement): void {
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

/** Builds the DOM of slides and the header from the parsed deck. */
export type Renderer = {
  /** A fresh `<section>` for slide `i`, with every step hidden. */
  buildSection(i: number): HTMLElement;
  buildHeader(): HTMLElement;
  /** Image URLs of slide `i`, for preload. */
  images(i: number): string[];
  /** Step count of slide `i` (0 if out of range). */
  steps(i: number): number;
};

export function createRenderer(meta: Frontmatter, slides: Slide[], base: URL, deckTheme: string): Renderer {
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
    const s = slides[i];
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

  return {
    buildSection,
    buildHeader,
    images: (i) => rendered[i]?.images ?? [],
    steps: (i) => rendered[i]?.steps ?? 0,
  };
}
