/**
 * `deck.ready`: one promise for "the first screen is complete".
 *
 * The deck tracks what it waits for (styles, fonts, media, deck scripts, the
 * GPU stage) with `when()`. Once all of it has settled, and two frames later
 * so the last DOM change is painted, it marks the deck:
 * `#glide[data-ready]`, `<html data-glide-ready="1">` (what `glide pdf` waits
 * for) and a `glide:ready` event. Failures count as settled: a broken image
 * must not hold the deck back forever.
 *
 * `abort()` (on `deck.destroy()` before that) rejects with an AbortError. The
 * promise is marked as handled, like `Animation.ready`, so a page that never
 * looks at `deck.ready` gets no unhandled rejection.
 */

export type ReadyState = {
  readonly promise: Promise<void>;
  /** Wait for these (with any already given) before marking `el` ready. Call once. */
  when(el: HTMLElement, waits: Iterable<Promise<unknown> | null | undefined>): void;
  /** Stop waiting. Rejects the promise unless it has already resolved. */
  abort(): void;
};

type Frame = () => Promise<void>;
const nextFrame: Frame = () => new Promise((r) => requestAnimationFrame(() => r()));

export function createReady(frame: Frame = nextFrame): ReadyState {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  promise.catch(() => {});
  let state: "pending" | "ready" | "aborted" = "pending";

  return {
    promise,
    when(el, waits) {
      void Promise.allSettled([...waits].filter((w) => w != null))
        // Fonts last: the stylesheet, scripts or new content may have started more loads.
        .then(() => document.fonts?.ready)
        .then(frame)
        .then(frame)
        .then(() => {
          if (state !== "pending") {
            return;
          }
          state = "ready";
          el.dataset.ready = "";
          document.documentElement.dataset.glideReady = "1";
          el.dispatchEvent(new CustomEvent("glide:ready", { bubbles: true }));
          resolve();
        });
    },
    abort() {
      if (state === "pending") {
        reject(new DOMException("The deck was destroyed before it was ready.", "AbortError"));
      }
      state = "aborted";
    },
  };
}

/** Settles once `link` has loaded or failed; at once if it already has. */
export function stylesheetReady(link: HTMLLinkElement | null): Promise<void> | null {
  if (!link || link.sheet) {
    return null;
  }
  return new Promise((res) => {
    link.addEventListener("load", () => res(), { once: true });
    link.addEventListener("error", () => res(), { once: true });
  });
}

export type MediaOpts = {
  /** Load lazy images and `preload="none"` videos too (print: every page must be complete). */
  eager?: boolean;
};

/**
 * Settles once the images under `root` are decoded and its videos have a frame
 * (`loadeddata`), or have failed. Lazy images and `preload="none"` videos are
 * the author's choice not to load up front, so they are skipped unless `eager`.
 */
export function mediaReady(root: ParentNode, opts: MediaOpts = {}): Promise<unknown> {
  const waits: Promise<unknown>[] = [];
  for (const img of root.querySelectorAll("img")) {
    if (opts.eager) {
      img.loading = "eager";
    } else if (img.loading === "lazy") {
      continue;
    }
    waits.push(img.decode().catch(() => {}));
  }
  for (const video of root.querySelectorAll("video")) {
    if (opts.eager && video.preload === "none") {
      video.preload = "auto";
    }
    const w = videoReady(video);
    if (w) {
      waits.push(w);
    }
  }
  return Promise.allSettled(waits);
}

/** Exported for tests. Null if there is nothing to wait for. */
export function videoReady(video: HTMLVideoElement): Promise<void> | null {
  const NO_SOURCE = 3;
  const HAVE_CURRENT_DATA = 2;
  const hasSource = !!(video.currentSrc || video.getAttribute("src") || video.querySelector("source"));
  if (
    !hasSource ||
    video.preload === "none" ||
    video.error ||
    video.networkState === NO_SOURCE ||
    video.readyState >= HAVE_CURRENT_DATA
  ) {
    return null;
  }
  return new Promise((res) => {
    const events = ["loadeddata", "error"];
    const done = () => {
      for (const e of events) {
        video.removeEventListener(e, done, true);
      }
      res();
    };
    // Capture: a <source> error does not bubble to the video.
    for (const e of events) {
      video.addEventListener(e, done, { capture: true });
    }
  });
}
