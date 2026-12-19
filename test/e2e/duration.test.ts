/**
 * Drives duration.md in headless Chrome and checks `--glide-duration` on
 * `#glide`: a deck-wide `glide.mount` (it runs right after the insert) sees
 * the transition's duration, the `transition` event sees the same, and
 * `change` sees `0s`. With reduced motion every mount sees `0s`.
 * Needs `pnpm build` and Chrome.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import type { Cdp } from "../../src/cli/pdf.ts";
import { openPage, skip, withDeck } from "./helpers.ts";

const md = fileURLToPath(new URL("./duration.md", import.meta.url));

type Entry = ["mount", number, string] | ["transition", number, number, string] | ["change", number, string];

test("--glide-duration in a real browser", { skip, timeout: 90_000 }, () => withDeck(md, run));

async function run(cdp: Cdp, port: number): Promise<void> {
  await animated(cdp, port);
  await reduced(cdp, port);
}

/** Open the deck, log the variable at mount, `transition` and `change`, and return helpers. */
async function open(cdp: Cdp, port: number, reducedMotion: boolean) {
  const page = await openPage(cdp, `http://127.0.0.1:${port}/`, { reducedMotion });
  const { evaluate, until } = page;
  await until("the deck to be ready", "document.documentElement.dataset.glideReady === '1'", 30_000);
  await evaluate(`(() => {
    const v = () => getComputedStyle(glide.el).getPropertyValue("--glide-duration").trim();
    window.__log = [];
    glide.mount(".slide", (el, { index }) => { window.__log.push(["mount", index, v()]); });
    glide.on("transition", (d) => window.__log.push(["transition", d.to, d.duration, v()]));
    glide.on("change", (d) => window.__log.push(["change", d.to, v()]));
  })()`);
  /** The log since the last call. */
  const take = () => evaluate<Entry[]>("window.__log.splice(0)");
  /** Go to slide `i` and wait for its `change`. */
  const go = async (i: number) => {
    await evaluate(`glide.goto(${i})`);
    await until(`slide ${i}`, `window.__log.some(([n, to]) => n === "change" && to === ${i})`);
  };
  const value = () => evaluate<string>(`getComputedStyle(glide.el).getPropertyValue("--glide-duration").trim()`);
  return { ...page, take, go, value };
}

async function animated(cdp: Cdp, port: number): Promise<void> {
  const { errors, take, go, value } = await open(cdp, port, false);

  // At start: 0s, and the deck-wide mount runs at once on slide 0.
  assert.equal(await value(), "0s");
  assert.deepEqual(await take(), [["mount", 0, "0s"]]);

  // The slide's own duration; back to 0s at `change`.
  await go(1);
  assert.deepEqual(await take(), [
    ["mount", 1, "1.25s"],
    ["transition", 1, 1.25, "1.25s"],
    ["change", 1, "0s"],
  ]);
  assert.equal(await value(), "0s");

  // Into a `transition: none` slide: a cut.
  await go(2);
  assert.deepEqual(await take(), [
    ["mount", 2, "0s"],
    ["change", 2, "0s"],
  ]);

  // The deck's duration.
  await go(3);
  assert.deepEqual(await take(), [
    ["mount", 3, "0.4s"],
    ["transition", 3, 0.4, "0.4s"],
    ["change", 3, "0s"],
  ]);

  await go(4);
  assert.deepEqual(await take(), [
    ["mount", 4, "0.3s"],
    ["transition", 4, 0.3, "0.3s"],
    ["change", 4, "0s"],
  ]);

  // Back out of slide 4: its back duration.
  await go(3);
  assert.deepEqual(await take(), [
    ["mount", 3, "0.7s"],
    ["transition", 3, 0.7, "0.7s"],
    ["change", 3, "0s"],
  ]);
  assert.equal(await value(), "0s");

  assert.deepEqual(errors, [], "no exceptions or console errors");
}

async function reduced(cdp: Cdp, port: number): Promise<void> {
  const { errors, take, go, value } = await open(cdp, port, true);

  assert.equal(await value(), "0s");
  assert.deepEqual(await take(), [["mount", 0, "0s"]]);

  // Reduced motion cuts, so no `transition` and 0s at mount.
  await go(1);
  assert.deepEqual(await take(), [
    ["mount", 1, "0s"],
    ["change", 1, "0s"],
  ]);
  await go(3);
  assert.deepEqual(await take(), [
    ["mount", 3, "0s"],
    ["change", 3, "0s"],
  ]);

  assert.deepEqual(errors, [], "no exceptions or console errors");
}
