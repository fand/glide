/**
 * Drives a small deck in headless Chrome with real key events and checks the
 * deck events (`glide.on`) and the console. Needs `pnpm build` (it serves the
 * deck with dist/cli.js) and Chrome.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import type { Cdp } from "../../src/cli/pdf.ts";
import { openPage, skip, sleep, withDeck } from "./helpers.ts";

const md = fileURLToPath(new URL("./deck.md", import.meta.url));

type Ev = [name: string, from: number, to: number];

test("deck events in a real browser", { skip, timeout: 90_000 }, () => withDeck(md, run));

async function run(cdp: Cdp, port: number): Promise<void> {
  const { errors, evaluate, until, key } = await openPage(cdp, `http://127.0.0.1:${port}/`);
  /** The events since the last call. */
  const take = () => evaluate<Ev[]>("window.__ev.splice(0)");
  const changed = (from: number, to: number) =>
    until(
      `change ${from} -> ${to}`,
      `window.__ev.some(([n, f, t]) => n === "change" && f === ${from} && t === ${to})`,
    );

  await until("the deck to be ready", "document.documentElement.dataset.glideReady === '1'", 30_000);
  await evaluate(`(() => {
    window.__ev = [];
    for (const n of ["transition", "change"]) {
      glide.on(n, (d) => {
        // In both events the new slide is the one on screen.
        const ok = Number(glide.currentSlide?.dataset.index) === d.to;
        window.__ev.push([ok ? n : n + ":wrong-currentSlide", d.from, d.to]);
      });
    }
    glide.on("step", (d) => window.__ev.push(["step", d.from, d.to]));
  })()`);
  assert.equal(await evaluate("glide.current"), 0);
  assert.deepEqual(await take(), [], "the first slide fires nothing");

  // Forward with a transition.
  await key("ArrowRight");
  await changed(0, 1);
  assert.deepEqual(await take(), [["transition", 0, 1], ["change", 0, 1]]);

  // Into a `transition: none` slide: a cut.
  await key("ArrowRight");
  await changed(1, 2);
  assert.deepEqual(await take(), [["change", 1, 2]]);

  // Back out of it: the leaving slide's transition, so a cut again.
  await key("ArrowLeft");
  await changed(2, 1);
  assert.deepEqual(await take(), [["change", 2, 1]]);

  // Back with a transition.
  await key("ArrowLeft");
  await changed(1, 0);
  assert.deepEqual(await take(), [["transition", 1, 0], ["change", 1, 0]]);

  // Two fast presses: one `change` for the whole burst, none for the slide in between.
  await key("ArrowRight");
  await key("ArrowRight");
  await changed(0, 2);
  await sleep(600);
  const burst = await take();
  assert.deepEqual(burst.filter(([n]) => n === "change"), [["change", 0, 2]]);
  assert.deepEqual(burst.at(-1), ["change", 0, 2]);

  // Steps fire `step` only.
  await key("ArrowRight");
  await changed(2, 3);
  await take();
  await key("ArrowRight");
  await until("the first step", `window.__ev.some(([n]) => n === "step")`);
  await key("ArrowLeft");
  await until("the step back", `window.__ev.filter(([n]) => n === "step").length === 2`);
  assert.deepEqual(await take(), [["step", 0, 1], ["step", 1, 0]]);

  // Seek bar: the counter opens it; a drag cuts and skips hidden slides.
  await evaluate(`document.querySelector("#overlay .counter").click()`);
  assert.equal(await evaluate("glide.el.hasAttribute('data-seek-open')"), true);
  assert.equal(await evaluate("document.querySelector('.seek-bar').max"), "4", "5 shown slides");
  assert.equal(await evaluate("document.querySelector('.seek-bar').value"), "3");
  await evaluate(`(() => {
    const bar = document.querySelector(".seek-bar");
    bar.value = "4";
    bar.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await changed(3, 5);
  assert.deepEqual(await take(), [["change", 3, 5]], "a cut: no transition event");
  // A click outside closes the bar and does not turn the page.
  await evaluate(`document.querySelector("#stage").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 300 }))`);
  assert.equal(await evaluate("glide.el.hasAttribute('data-seek-open')"), false);
  assert.equal(await evaluate("glide.current"), 5);
  // Keys still move the thumb.
  await key("ArrowLeft");
  await changed(5, 3);
  assert.equal(await evaluate("document.querySelector('.seek-bar').value"), "3");

  assert.deepEqual(errors, [], "no exceptions or console errors");
}
