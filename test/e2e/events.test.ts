/**
 * Drives a small deck in headless Chrome with real key events and checks the
 * deck events (`deck.on`) and the console. Needs `pnpm build` (it serves the
 * deck with dist/cli.js) and Chrome.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import net from "node:net";
import { spawn } from "node:child_process";
import { findChrome, launchChrome, type Cdp } from "../../src/cli/pdf.ts";

const chrome = findChrome();
const cli = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
const md = fileURLToPath(new URL("./deck.md", import.meta.url));
const skip = !chrome ? "Chrome not found" : !fs.existsSync(cli) ? "run pnpm build first" : false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEYS = { ArrowRight: 39, ArrowLeft: 37 };

type Ev = [name: string, from: number, to: number];

/** A port that is free right now. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

/** Serve the deck with the built CLI. Resolves once it answers. */
async function serve(): Promise<{ port: number; close(): Promise<void> }> {
  const port = await freePort();
  const child = spawn(process.execPath, [cli, "--no-open", "-p", String(port), md], { stdio: "ignore" });
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((r) => child.once("exit", r));
      child.kill();
      await exited;
    }
  };
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) {
      break;
    }
    if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) {
      return { port, close };
    }
    await sleep(100);
  }
  await close();
  throw new Error("the glide server did not start");
}

test("deck events in a real browser", { skip, timeout: 90_000 }, async () => {
  const server = await serve();
  // Software WebGL where there is no GPU (CI).
  const browser = launchChrome(chrome as string, ["--window-size=1280,720", "--enable-unsafe-swiftshader"]);
  try {
    await Promise.race([run(browser.cdp, server.port), browser.died]);
  } finally {
    await browser.close();
    await server.close();
  }
});

async function run(cdp: Cdp, port: number): Promise<void> {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const errors: string[] = [];
  cdp.on("Runtime.exceptionThrown", (p) => {
    errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception");
  });
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") {
      errors.push(p.args.map((a: any) => a.value ?? a.description).join(" "));
    }
  });
  await cdp.send("Runtime.enable", {}, sessionId);

  const evaluate = async <T>(expression: string): Promise<T> => {
    const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    }
    return r.result.value as T;
  };
  const until = async (what: string, expression: string, timeout = 15_000): Promise<void> => {
    const start = Date.now();
    while (!(await evaluate<boolean>(expression).catch(() => false))) {
      if (Date.now() - start > timeout) {
        const state = await evaluate<string>("JSON.stringify({ ev: window.__ev, cur: window.glide?.current })").catch(() => "?");
        throw new Error(`timed out waiting for ${what}: ${state}\n${errors.join("\n")}`);
      }
      await sleep(50);
    }
  };
  const key = async (k: keyof typeof KEYS): Promise<void> => {
    const base = { key: k, code: k, windowsVirtualKeyCode: KEYS[k] };
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...base }, sessionId);
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base }, sessionId);
  };
  /** The events since the last call. */
  const take = () => evaluate<Ev[]>("window.__ev.splice(0)");
  const changed = (from: number, to: number) =>
    until(
      `change ${from} -> ${to}`,
      `window.__ev.some(([n, f, t]) => n === "change" && f === ${from} && t === ${to})`,
    );

  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/` }, sessionId);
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
