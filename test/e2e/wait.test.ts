/**
 * Drives wait.md in headless Chrome and checks `glide.waitFor()`: a deck script
 * and the first slide's inline script each hold `glide.ready` until the test
 * releases their promise. Needs `pnpm build` and Chrome.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import type { Cdp } from "../../src/cli/pdf.ts";
import { openPage, skip, sleep, withDeck } from "./helpers.ts";

const md = fileURLToPath(new URL("./wait.md", import.meta.url));

test("deck.waitFor in a real browser", { skip, timeout: 90_000 }, () => withDeck(md, run));

async function run(cdp: Cdp, port: number): Promise<void> {
  // Each order shows that the gate released last still holds ready.
  await check(cdp, port, ["__releaseSlide", "__releaseDeck"]);
  await check(cdp, port, ["__releaseDeck", "__releaseSlide"]);
}

async function check(cdp: Cdp, port: number, order: [string, string]): Promise<void> {
  const { errors, evaluate, until } = await openPage(cdp, `http://127.0.0.1:${port}/`);
  const isReady = () => evaluate<boolean>("document.documentElement.dataset.glideReady === '1'");

  // Not `until` ready here: the deck must not get there on its own.
  await until("the scripts to run", "window.__deckRan === true && window.__slideRan === true && !!window.glide", 30_000);
  await sleep(500);
  assert.equal(await isReady(), false, "both gates hold ready");

  await evaluate(`window.${order[0]}()`);
  await sleep(500);
  assert.equal(await isReady(), false, `${order[1]} still holds ready`);

  await evaluate(`window.${order[1]}()`);
  await until("the deck to be ready", "document.documentElement.dataset.glideReady === '1'");
  assert.equal(await evaluate("glide.ready.then(() => true)"), true);
  assert.equal(await evaluate("glide.el.hasAttribute('data-ready')"), true);

  assert.deepEqual(errors, [], "no exceptions or console errors");
}
