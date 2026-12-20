import type { Slide } from "./parse.ts";
import { el, type Renderer } from "./render.ts";
import { formatHash } from "./steps.ts";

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

export type OverlayOpts = {
  /** `#glide`: the seek bar state and the section name go on it. */
  glideEl: HTMLElement;
  slides: Slide[];
  render: Renderer;
  hasHeader: boolean;
  deckTheme: string;
  embed: boolean;
  seekBar: boolean;
  prev(): void;
  next(): void;
  toggleFullscreen(): void;
  /** The seek bar moved to slide `index`. */
  seek(index: number): void;
};

/** What sits above the slides: header, section label, page counter, seek bar, embed bar, help. */
export type Overlay = {
  el: HTMLElement;
  help: HTMLElement;
  /** Show slide `i` in the counter and section label. */
  showSlide(i: number): void;
  /** Follow the theme of the slide on screen. */
  setTheme(theme: string): void;
  /** Move the seek bar's thumb to slide `current`. */
  syncSeek(current: number): void;
  /** Point the embed bar's "open in a new tab" link at `current` and `step`. */
  syncOpenLink(current: number, step: number): void;
  readonly helpOpen: boolean;
  toggleHelp(open?: boolean): void;
  destroy(): void;
};

export function createOverlay(o: OverlayOpts): Overlay {
  const { glideEl, slides } = o;
  const overlay = el("div", { id: "overlay", class: `theme-${o.deckTheme}` });
  /** Slides the seek bar can reach: all but `<!-- hide -->` ones. */
  const seekable = slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  const useSeek = o.seekBar && seekable.length > 1;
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

  if (o.hasHeader) {
    overlay.appendChild(o.render.buildHeader());
  }
  let openLink: HTMLAnchorElement | null = null;
  if (o.embed) {
    const bar = el("div", { class: "embed-bar" });
    const button = (label: string, text: string, onClick: () => void) => {
      const b = el("button", { type: "button", "aria-label": label, title: label });
      b.textContent = text;
      b.addEventListener("click", onClick);
      return b;
    };
    bar.append(button("Previous", "‹", () => o.prev()), counter, button("Next", "›", () => o.next()));
    if (document.fullscreenEnabled) {
      bar.append(button("Fullscreen", "⛶", () => o.toggleFullscreen()));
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

  function toggleHelp(open = help.hidden): void {
    help.className = overlay.className;
    help.hidden = !open;
  }
  help.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleHelp(false);
  });

  let current = -1;
  function syncSeek(i: number): void {
    current = i;
    if (!seekBar) {
      return;
    }
    // A hidden slide: the shown slide before it.
    let pos = 0;
    seekable.forEach((s, p) => {
      if (s <= current) {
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
      syncSeek(current);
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
    const r = overlay.getBoundingClientRect();
    const a = seekAnchor.getBoundingClientRect();
    glideEl.style.setProperty("--seek-right", `${r.right - a.left}px`);
    glideEl.style.setProperty("--seek-center", `${r.bottom - (a.top + a.bottom) / 2}px`);
  }
  const seekResize = seekAnchor ? new ResizeObserver(placeSeek) : null;
  if (seekBar && seekAnchor) {
    seekResize?.observe(seekAnchor);
    seekResize?.observe(overlay);
    counter.addEventListener("click", () => toggleSeek());
    seekBar.addEventListener("input", () => {
      const to = seekable[Number(seekBar.value)];
      if (to !== undefined) {
        o.seek(to);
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

  return {
    el: overlay,
    help,
    showSlide(i) {
      counter.textContent = `${i + 1} / ${slides.length}`;
      // In the overlay, so the label does not go through the transition.
      const name = slides[i].section;
      sectionLabel.textContent = name ?? "";
      if (name === undefined) {
        delete glideEl.dataset.section;
      } else {
        glideEl.dataset.section = name;
      }
    },
    setTheme(theme) {
      overlay.className = `theme-${theme}`;
      help.className = overlay.className;
    },
    syncSeek,
    syncOpenLink(i, step) {
      if (!openLink) {
        return;
      }
      // The deck page without `?embed`.
      const url = new URL(location.href);
      url.searchParams.delete("embed");
      url.hash = formatHash(i, step);
      openLink.href = url.href;
    },
    get helpOpen() {
      return !help.hidden;
    },
    toggleHelp,
    destroy() {
      window.removeEventListener("click", onSeekOutside, true);
      seekResize?.disconnect();
    },
  };
}
