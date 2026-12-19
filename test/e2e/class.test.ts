/**
 * Drives class.md in headless Chrome and checks `<!-- class: ... -->`: the
 * section gets the classes, and a `:has()` rule in the deck's css styles the
 * section label on that slide only, live and in print. Needs `pnpm build` and Chrome.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import type { Cdp } from "../../src/cli/pdf.ts";
import { openPage, skip, withDeck } from "./helpers.ts";

const md = fileURLToPath(new URL("./class.md", import.meta.url));

test("class directive in a real browser", { skip, timeout: 90_000 }, () => withDeck(md, run));

async function run(cdp: Cdp, port: number): Promise<void> {
  await live(cdp, port);
  await print(cdp, port);
}

async function live(cdp: Cdp, port: number): Promise<void> {
  const { errors, evaluate, until } = await openPage(cdp, `http://127.0.0.1:${port}/`);
  /** Go to slide `i` and wait for its `change`. */
  const go = async (i: number) => {
    await evaluate(`window.__changes = []; glide.goto(${i})`);
    await until(`slide ${i}`, `window.__changes.includes(${i})`);
  };
  /** Wait for the label's opacity; it fades with a css transition. */
  const labelOpacity = (v: string) =>
    until(
      `label opacity ${v}`,
      `getComputedStyle(document.querySelector("#overlay .section-label")).opacity === ${JSON.stringify(v)}`,
    );

  await until("the deck to be ready", "document.documentElement.dataset.glideReady === '1'", 30_000);
  await evaluate(`(() => {
    window.__changes = [];
    glide.on("change", (d) => window.__changes.push(d.to));
  })()`);

  const classes = await evaluate<string[]>("[...glide.currentSlide.classList]");
  assert.equal(classes[0], "slide");
  assert.ok(classes.some((c) => c.startsWith("layout-")), classes.join(" "));
  assert.ok(classes.some((c) => c.startsWith("theme-")), classes.join(" "));
  assert.deepEqual(classes.slice(-2), ["no-label", "extra"]);
  assert.equal(await evaluate("document.querySelector('#overlay .section-label').textContent"), "Part 1");
  await labelOpacity("0");

  await go(1);
  assert.equal(await evaluate("glide.currentSlide.classList.contains('no-label')"), false);
  await labelOpacity("1");

  await go(0);
  await labelOpacity("0");

  assert.deepEqual(errors, [], "no exceptions or console errors");
}

async function print(cdp: Cdp, port: number): Promise<void> {
  const { errors, evaluate, until } = await openPage(cdp, `http://127.0.0.1:${port}/?print`);
  await until("the print pages", "document.querySelectorAll('.print-page > .slide').length === 2", 30_000);
  // The deck's css may land after the pages.
  await until(
    "the deck css",
    "getComputedStyle(document.querySelector('.print-overlay .section-label')).display === 'none'",
  );

  const pages = await evaluate<{ classes: string[]; label: string }[]>(`
    [...document.querySelectorAll(".print-page")].map((p) => ({
      classes: [...p.querySelector(".slide").classList],
      label: getComputedStyle(p.querySelector(".print-overlay .section-label")).display,
    }))
  `);
  assert.equal(pages[0].classes[0], "slide");
  assert.deepEqual(pages[0].classes.slice(-2), ["no-label", "extra"]);
  assert.equal(pages[1].classes.includes("no-label"), false);
  assert.equal(pages[1].classes.includes("extra"), false);
  // The deck's `.print-page:has(...)` rule hides the label on slide 0 only.
  assert.equal(pages[0].label, "none");
  assert.notEqual(pages[1].label, "none");

  assert.deepEqual(errors, [], "no exceptions or console errors");
}
