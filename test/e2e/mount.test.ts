/**
 * Drives mount.md in headless Chrome and checks `glide.mount()`: deck-wide
 * registrations, slide-script registrations through the bound `glide`, late
 * module scripts, async set-up functions and the deck script path. Slide
 * scripts and the deck script record what happens in `window.__log`.
 * Needs `pnpm build` and Chrome.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import type { Cdp } from "../../src/cli/pdf.ts";
import { openPage, skip, sleep, withDeck } from "./helpers.ts";

const md = fileURLToPath(new URL("./mount.md", import.meta.url));

type Entry = [string, ...unknown[]];

test("deck.mount in a real browser", { skip, timeout: 90_000 }, () => withDeck(md, run));

async function run(cdp: Cdp, port: number): Promise<void> {
  const { errors, evaluate, until } = await openPage(cdp, `http://127.0.0.1:${port}/`);
  /** The log entries since the last call whose tag is in `tags`. */
  const take = async (...tags: string[]) =>
    (await evaluate<Entry[]>("window.__log.splice(0)")).filter(([t]) => tags.includes(t));
  const logged = (entry: Entry) =>
    until(JSON.stringify(entry), `window.__log.some((e) => JSON.stringify(e) === ${JSON.stringify(JSON.stringify(entry))})`);
  /** Go to slide `i` and wait for its `change`. */
  const go = async (i: number) => {
    await evaluate(`window.__changes = []; glide.goto(${i})`);
    await until(`slide ${i}`, `window.__changes.includes(${i})`);
  };
  /** Resolve the promise a slide script waits on with `__hold(k)`, once it waits. */
  const release = async (k: string) => {
    await until(`hold ${k}`, `typeof window.__gates[${JSON.stringify(k)}] === "function"`);
    await evaluate(`window.__gates[${JSON.stringify(k)}]()`);
  };
  /** Let promise callbacks run. */
  const tick = () => evaluate("new Promise((r) => setTimeout(r, 0))");

  await until("the deck to be ready", "document.documentElement.dataset.glideReady === '1'", 30_000);

  // The deck script's `glide.mount` got the first slide with no call by hand.
  assert.deepEqual(await take("D", "D-"), [["D", 0, true]]);

  await evaluate(`(() => {
    window.__changes = [];
    glide.on("change", (d) => window.__changes.push(d.to));
    window.__gates = {};
    window.__hold = (k) => new Promise((r) => { window.__gates[k] = r; });
    window.__offA = glide.mount(".slide", (el, { slide, index }) => {
      window.__log.push([
        "A",
        index,
        el === slide,
        slide.dataset.index === String(index),
        slide === glide.currentSlide,
        !!el.closest("[data-glide-clone]"),
      ]);
      return () => window.__log.push(["A-", index]);
    });
    glide.mount(".m", (el, { index }) => {
      window.__log.push(["B", index, el.textContent, !!el.closest("[data-glide-clone]")]);
      return () => window.__log.push(["B-", index, el.textContent]);
    });
  })()`);

  // 1. Deck-wide: runs at once on the slide on screen; the section matches `.slide`.
  assert.deepEqual(await take("A", "A-", "B", "B-"), [["A", 0, true, true, true, false]]);

  // 2. Each later mount, in document order, never on a clone. The old slide's
  // cleanups run once, before the new slide's set-up. 0 -> 1 has a transition.
  await go(1);
  assert.deepEqual(await take("A", "A-", "B", "B-"), [
    ["A-", 0],
    ["A", 1, true, true, true, false],
    ["B", 1, "a", false],
    ["B", 1, "b", false],
  ]);

  // 4. A slide script's `glide.mount` runs after the deck-wide ones.
  await go(2);
  assert.deepEqual(await take("A", "A-", "B", "B-", "x", "x-"), [
    ["A-", 1],
    ["B-", 1, "a"],
    ["B-", 1, "b"],
    ["A", 2, true, true, true, false],
    ["x", 2],
  ]);
  // It ends with its slide: slide 3 has an #x too, but no script.
  await go(3);
  assert.deepEqual(await take("A", "A-", "x", "x-"), [
    ["A-", 2],
    ["x-", 2],
    ["A", 3, true, true, true, false],
  ]);
  // Back to 2: a new mount runs it once, not twice.
  await go(2);
  assert.deepEqual(await take("x", "x-"), [["x", 2]]);
  await go(3);
  assert.deepEqual(await take("x", "x-"), [["x-", 2]]);

  // Fast 3 -> 2 -> 3 -> 2: every set-up is cleaned up once, nothing is left behind.
  await evaluate(`window.__changes = []; glide.goto(2); glide.goto(3); glide.goto(2);`);
  await until("slide 2", `glide.current === 2 && window.__changes.at(-1) === 2`);
  await sleep(300);
  await go(3);
  const burst = await take("A", "A-", "x", "x-");
  const count = (tag: string) => burst.filter(([t]) => t === tag).length;
  assert.ok(count("x") >= 1, "slide 2 mounted");
  assert.equal(count("x-"), count("x"), "each slide-script set-up cleaned up once");
  // Slide 3 was mounted before the burst and is mounted after it.
  assert.equal(count("A-"), count("A"), "each deck-wide set-up cleaned up once");
  assert.deepEqual(burst.at(-1), ["A", 3, true, true, true, false]);

  // 5. A module that calls `glide.mount` after its slide is gone does nothing,
  // even though slide 5 has a matching #y.
  await go(4);
  await until("module 1 waits", `typeof window.__gates.y1 === "function"`);
  await go(5);
  await release("y1");
  await logged(["y-ran", 1]);
  assert.deepEqual(await take("y"), [], "a late module does not attach to the next slide");

  // 4 -> 5 -> 4: the first mount's late script does not attach to the new section.
  await go(4);
  await until("module 2 waits", `typeof window.__gates.y2 === "function"`);
  await go(5);
  await go(4);
  await until("module 3 waits", `typeof window.__gates.y3 === "function"`);
  await release("y2");
  await logged(["y-ran", 2]);
  await release("y3");
  await logged(["y-ran", 3]);
  assert.deepEqual(await take("y"), [["y", 3]], "only the mounted section's script attaches");

  // 6. An async set-up: the cleanup it resolves to runs at unmount.
  await go(6);
  await logged(["z", "z1"]);
  await release("z1");
  await tick();
  assert.deepEqual(await take("z-"), [], "not before unmount");
  await go(5);
  assert.deepEqual(await take("z", "z-"), [["z-", "z1"]]);
  // If the slide is gone before the promise settles, the cleanup runs at once.
  await go(6);
  await logged(["z", "z2"]);
  await go(5);
  assert.deepEqual(await take("z-"), []);
  await release("z2");
  await logged(["z-", "z2"]);
  await take();

  // 3. The off function runs the live cleanup and stops later calls.
  await evaluate("window.__offA()");
  assert.deepEqual(await take("A", "A-"), [["A-", 5]]);
  await evaluate("window.__offA()");
  await go(6);
  await go(5);
  assert.deepEqual(await take("A", "A-"), [], "no calls after off, no second cleanup");

  // The deck script's registration kept running on every mount.
  await go(4);
  assert.deepEqual(await take("D", "D-"), [["D-", 5], ["D", 4, true]]);
  await release("y4");
  await logged(["y-ran", 4]);

  // 7.
  assert.deepEqual(errors, [], "no exceptions or console errors");
}
