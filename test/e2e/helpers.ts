/**
 * Shared helpers for the e2e tests: serve a deck with the built CLI, open it
 * in headless Chrome and drive it over CDP. Needs `pnpm build` and Chrome.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import net from "node:net";
import { spawn } from "node:child_process";
import { findChrome, launchChrome, type Cdp } from "../../src/cli/pdf.ts";

export const chrome = findChrome();
const cli = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
export const skip = !chrome ? "Chrome not found" : !fs.existsSync(cli) ? "run pnpm build first" : false;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEYS = { ArrowRight: 39, ArrowLeft: 37 };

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

/** Serve the deck `md` with the built CLI. Resolves once it answers. */
async function serve(md: string): Promise<{ port: number; close(): Promise<void> }> {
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

/** Serve `md`, start Chrome, run `fn`, then stop both. */
export async function withDeck(md: string, fn: (cdp: Cdp, port: number) => Promise<void>): Promise<void> {
  const server = await serve(md);
  // Software WebGL where there is no GPU (CI).
  const browser = launchChrome(chrome as string, ["--window-size=1280,720", "--enable-unsafe-swiftshader"]);
  try {
    await Promise.race([fn(browser.cdp, server.port), browser.died]);
  } finally {
    await browser.close();
    await server.close();
  }
}

export type Page = {
  /** Exceptions and console errors so far. */
  errors: string[];
  evaluate<T>(expression: string): Promise<T>;
  /** Wait until `expression` is true. */
  until(what: string, expression: string, timeout?: number): Promise<void>;
  key(k: keyof typeof KEYS): Promise<void>;
};

/** Open `url` in a new tab and collect its errors. `reducedMotion` emulates `prefers-reduced-motion: reduce`. */
export async function openPage(cdp: Cdp, url: string, opts: { reducedMotion?: boolean } = {}): Promise<Page> {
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
        const state = await evaluate<string>(
          "JSON.stringify({ ev: window.__ev, log: window.__log, cur: window.glide?.current })",
        ).catch(() => "?");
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

  if (opts.reducedMotion) {
    const features = [{ name: "prefers-reduced-motion", value: "reduce" }];
    await cdp.send("Emulation.setEmulatedMedia", { features }, sessionId);
  }
  await cdp.send("Page.navigate", { url }, sessionId);
  return { errors, evaluate, until, key };
}
