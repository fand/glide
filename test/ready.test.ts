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
  // No DOM event: scripts use `deck.ready`.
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
