import { test } from "node:test";
import assert from "node:assert/strict";
import { createReady, videoReady } from "../src/runtime/ready.ts";

// Just enough DOM for ready.ts.
function fakeDom() {
  const html = { dataset: {} as Record<string, string> };
  (globalThis as { document?: unknown }).document = { documentElement: html, fonts: { ready: Promise.resolve() } };
  const events: string[] = [];
  const el = {
    dataset: {} as Record<string, string>,
    dispatchEvent(e: Event) {
      events.push(e.type);
      return true;
    },
  } as unknown as HTMLElement;
  return { html, el, events };
}

const frame = () => new Promise<void>((r) => setTimeout(r, 0));

test("ready waits for everything, failures included, then marks the deck", async () => {
  const { html, el, events } = fakeDom();
  const ready = createReady(frame);
  let late = false;
  ready.when(el, [
    new Promise((r) => setTimeout(() => ((late = true), r(null)), 30)),
    Promise.reject(new Error("broken image")),
    null,
    undefined,
  ]);
  await frame();
  assert.equal(el.dataset.ready, undefined);
  await ready.promise;
  assert.ok(late);
  assert.equal(el.dataset.ready, "");
  assert.equal(html.dataset.glideReady, "1");
  // No DOM event: scripts use `glide.ready`.
  assert.deepEqual(events, []);
});

test("abort before ready rejects with AbortError and marks nothing", async () => {
  const { html, el, events } = fakeDom();
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  process.on("unhandledRejection", onUnhandled);
  try {
    const ready = createReady(frame);
    ready.when(el, [new Promise((r) => setTimeout(r, 20))]);
    ready.abort();
    await assert.rejects(ready.promise, (e: Error) => e.name === "AbortError");
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(el.dataset.ready, undefined);
    assert.equal(html.dataset.glideReady, undefined);
    assert.deepEqual(events, []);

    // Nobody looks at this one: no unhandled rejection either.
    createReady(frame).abort();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("abort after ready keeps it resolved", async () => {
  const { el } = fakeDom();
  const ready = createReady(frame);
  ready.when(el, []);
  await ready.promise;
  ready.abort();
  await ready.promise;
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A promise and the function that resolves it. */
function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}

test("add before when: ready waits for it", async () => {
  const { html, el } = fakeDom();
  const ready = createReady(frame);
  const g = gate();
  ready.add(g.p);
  ready.when(el, []);
  await sleep(20);
  assert.equal(el.dataset.ready, undefined);
  g.open();
  await ready.promise;
  assert.equal(el.dataset.ready, "");
  assert.equal(html.dataset.glideReady, "1");
});

test("add while the first list is pending: ready waits for it too", async () => {
  const { el } = fakeDom();
  const ready = createReady(frame);
  const first = gate();
  const second = gate();
  ready.when(el, [first.p]);
  await sleep(5);
  ready.add(second.p);
  first.open();
  await sleep(20);
  assert.equal(el.dataset.ready, undefined, "the second wait holds it");
  second.open();
  await ready.promise;
  assert.equal(el.dataset.ready, "");
});

test("add during the frames: another full pass before ready, and no spin", async () => {
  const { el } = fakeDom();
  let fonts = 0;
  Object.defineProperty(document, "fonts", {
    get: () => {
      fonts++;
      return { ready: Promise.resolve() };
    },
    configurable: true,
  });
  const late = gate();
  let frames = 0;
  const ready = createReady(() => {
    frames++;
    // Like a font load that makes an effect capture again.
    if (frames === 2) {
      ready.add(late.p);
    }
    return frame();
  });
  ready.when(el, []);
  await sleep(30);
  assert.equal(el.dataset.ready, undefined);
  // A second pass waits for `late` before its fonts and frames.
  assert.equal(frames, 2);
  assert.equal(fonts, 1);
  await sleep(30);
  assert.equal(frames, 2, "no new frames while nothing new comes in");
  late.open();
  await ready.promise;
  assert.equal(frames, 4);
  assert.equal(fonts, 2);
  assert.equal(el.dataset.ready, "");
});

test("an added wait that rejects counts as settled, with no unhandled rejection", async () => {
  const { el } = fakeDom();
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  process.on("unhandledRejection", onUnhandled);
  try {
    let frames = 0;
    const ready = createReady(() => {
      frames++;
      // Rejects before the next pass awaits it.
      if (frames === 1) {
        ready.add(Promise.reject(new Error("broken effect")));
      }
      return frame();
    });
    ready.add(Promise.reject(new Error("broken logo")));
    ready.when(el, []);
    await ready.promise;
    assert.equal(el.dataset.ready, "");
    await sleep(20);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("add after ready does nothing", async () => {
  const { el } = fakeDom();
  const ready = createReady(frame);
  ready.when(el, []);
  await ready.promise;
  ready.add(new Promise(() => {}));
  assert.equal(el.dataset.ready, "");
  await ready.promise;
});

test("abort while an added wait is pending rejects and marks nothing", async () => {
  const { html, el } = fakeDom();
  const ready = createReady(frame);
  const g = gate();
  ready.add(g.p);
  ready.when(el, []);
  await sleep(5);
  ready.abort();
  await assert.rejects(ready.promise, (e: Error) => e.name === "AbortError");
  g.open();
  // Added after abort: ignored, does not throw.
  ready.add(Promise.resolve());
  await sleep(30);
  assert.equal(el.dataset.ready, undefined);
  assert.equal(html.dataset.glideReady, undefined);
});

test("videoReady skips videos with nothing to load", () => {
  const video = (v: Partial<Record<string, unknown>>) =>
    ({
      currentSrc: "",
      preload: "auto",
      error: null,
      networkState: 0,
      readyState: 0,
      getAttribute: () => null,
      querySelector: () => null,
      addEventListener() {},
      removeEventListener() {},
      ...v,
    }) as unknown as HTMLVideoElement;
  assert.equal(videoReady(video({})), null, "no source");
  assert.equal(videoReady(video({ currentSrc: "a.mp4", readyState: 2 })), null, "has a frame");
  assert.equal(videoReady(video({ currentSrc: "a.mp4", preload: "none" })), null, "preload none");
  assert.equal(videoReady(video({ currentSrc: "a.mp4", networkState: 3 })), null, "no usable source");
  assert.equal(videoReady(video({ currentSrc: "a.mp4", error: {} })), null, "failed");
  assert.ok(videoReady(video({ currentSrc: "a.mp4" })) instanceof Promise);
});
