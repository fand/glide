import { isHicCanvas } from "@vfx-js/core";
import { fitCode } from "./render.ts";
import type { State } from "./types.ts";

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

export function toggleFullscreen(el: HTMLElement): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void el.requestFullscreen?.().catch((err: unknown) => {
      console.warn("glide: fullscreen failed:", err);
    });
  }
}

export type InputActions = {
  next(): void;
  prev(): void;
  first(): void;
  last(): void;
  toggleFullscreen(): void;
  readonly helpOpen: boolean;
  toggleHelp(open: boolean): void;
};

/**
 * Keys, clicks, swipes and the wheel on the live deck `glideEl`.
 * Returns a function that removes the listeners.
 */
export function attachInput(glideEl: HTMLElement, state: State, a: InputActions): () => void {
  function scrollSlide(dir: 1 | -1): void {
    state.mounted?.scrollBy({ top: dir * state.mounted.clientHeight * 0.25 });
  }

  // Scroll by hand: native wheel scrolling does not reach children of an
  // HTML-in-Canvas wrapper.
  function onWheel(e: WheelEvent): void {
    const mounted = state.mounted;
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
    if (state.mounted) {
      fitCode(state.mounted);
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (a.helpOpen) {
      // Any key closes the help; it must not turn the page.
      if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) {
        a.toggleHelp(false);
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
        a.next();
        break;
      case "ArrowLeft":
      case "h":
      case "PageUp":
        a.prev();
        break;
      case "Home":
        a.first();
        break;
      case "End":
        a.last();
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
        a.toggleFullscreen();
        break;
      case "?":
        a.toggleHelp(true);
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
        a.next();
      } else {
        a.prev();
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
    if (y === undefined || !state.mounted || !(e.target instanceof Element) || !isHicCanvas(e.target)) {
      return;
    }
    if (touchY !== null) {
      state.mounted.scrollBy({ top: touchY - y });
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
      a.prev();
    } else if (x > 0.6) {
      a.next();
    }
  }

  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  glideEl.addEventListener("pointerdown", onPointerDown);
  glideEl.addEventListener("pointerup", onPointerUp);
  glideEl.addEventListener("pointercancel", onPointerCancel);
  glideEl.addEventListener("touchmove", onTouchMove, { passive: true });
  glideEl.addEventListener("touchend", onTouchEnd);
  glideEl.addEventListener("touchcancel", onTouchEnd);
  glideEl.addEventListener("click", onClick);
  glideEl.addEventListener("wheel", onWheel, { passive: false });
  // The glideEl listeners go with glideEl.remove().
  return () => {
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
  };
}
