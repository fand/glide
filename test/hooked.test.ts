import { test } from "node:test";
import assert from "node:assert/strict";
import type { Transition, TransitionEffectContext, TransitionRun } from "@vfx-js/core";
import { createHook } from "../src/runtime/transitions/hooked.ts";

type Call = [string, unknown, unknown];

// Records each call with its argument and `this`.
function fakeClass() {
  const calls: Call[] = [];
  class Fake implements Transition {
    params: unknown;
    constructor(params?: unknown) {
      this.params = params;
    }
    start(run: TransitionRun) {
      calls.push(["start", run, this]);
    }
    update(ctx: TransitionEffectContext) {
      calls.push(["update", ctx, this]);
    }
    end() {
      calls.push(["end", undefined, this]);
    }
  }
  return { Fake, calls };
}

const run = (duration = 0.5): TransitionRun => ({ reverse: false, duration });
const ctx = {} as TransitionEffectContext;

test("parent start / update / end still run with the right args and this", () => {
  const { Fake, calls } = fakeClass();
  const hook = createHook();
  const Sub = hook.hooked(Fake);
  const t = new Sub({ a: 1 });
  assert.ok(t instanceof Fake);
  assert.deepEqual(t.params, { a: 1 });
  const r = run();
  t.start?.(r);
  t.update?.(ctx);
  t.end?.();
  assert.deepEqual(calls, [
    ["start", r, t],
    ["update", ctx, t],
    ["end", undefined, t],
  ]);
});

test("the callback fires once per run, on the first update, with ease and duration", () => {
  const { Fake } = fakeClass();
  const hook = createHook();
  const fired: unknown[][] = [];
  hook.set((...args) => fired.push(args));
  const t = new (hook.hooked(Fake))();
  t.start?.(run(0.8));
  assert.equal(fired.length, 0);
  t.update?.(ctx);
  t.update?.(ctx);
  t.update?.(ctx);
  assert.deepEqual(fired, [["smoothstep", 0.8]]);

  // A second run on the same instance fires again.
  t.end?.();
  t.start?.(run(0.3));
  t.update?.(ctx);
  assert.deepEqual(fired, [
    ["smoothstep", 0.8],
    ["smoothstep", 0.3],
  ]);
});

test("no fire when end() comes before any update()", () => {
  const { Fake } = fakeClass();
  const hook = createHook();
  let fired = 0;
  hook.set(() => fired++);
  const t = new (hook.hooked(Fake))();
  t.start?.(run());
  t.end?.();
  t.update?.(ctx);
  assert.equal(fired, 0);
});

test("a cleared slot means no fire; a newer set() is not cleared by an older clear", () => {
  const { Fake } = fakeClass();
  const hook = createHook();
  const fired: string[] = [];
  const clearA = hook.set(() => fired.push("a"));
  clearA();
  const t = new (hook.hooked(Fake))();
  t.start?.(run());
  t.update?.(ctx);
  assert.equal(fired.length, 0);

  const clearB = hook.set(() => fired.push("b"));
  hook.set(() => fired.push("c"));
  clearB();
  t.start?.(run());
  t.update?.(ctx);
  assert.deepEqual(fired, ["c"]);
});

test("start() takes the slot, so a later set() does not change a run in flight", () => {
  const { Fake } = fakeClass();
  const hook = createHook();
  const fired: string[] = [];
  const clear = hook.set(() => fired.push("a"));
  const t = new (hook.hooked(Fake))();
  t.start?.(run());
  clear();
  hook.set(() => fired.push("b"));
  t.update?.(ctx);
  assert.deepEqual(fired, ["a"]);
});

test("the same class gives the same subclass; hooks don't share callbacks", () => {
  const { Fake } = fakeClass();
  const one = createHook();
  const two = createHook();
  assert.equal(one.hooked(Fake), one.hooked(Fake));
  const fired: string[] = [];
  one.set(() => fired.push("one"));
  const t = new (two.hooked(Fake))();
  t.start?.(run());
  t.update?.(ctx);
  assert.deepEqual(fired, []);
});

test("an ease set as a field on the base class is kept and passed on", () => {
  class Linear implements Transition {
    ease = "linear" as const;
    readonly name = "linear-fake";
  }
  const hook = createHook();
  const fired: unknown[][] = [];
  hook.set((...args) => fired.push(args));
  const t: Transition = new (hook.hooked(Linear))();
  assert.equal(t.ease, "linear");
  assert.equal(t.name, "linear-fake");
  // The base has no start / update / end; the subclass must not throw.
  t.start?.(run(1));
  t.update?.(ctx);
  t.end?.();
  assert.deepEqual(fired, [["linear", 1]]);
});

test("started() gives the duration of the run that took the fn, else null", () => {
  const { Fake } = fakeClass();
  const hook = createHook();
  const a = () => {};
  hook.set(a);
  assert.equal(hook.started(a), null, "no run took it yet");
  const t = new (hook.hooked(Fake))();
  t.start?.(run(1.25));
  assert.equal(hook.started(a), 1.25);
  assert.equal(hook.started(() => {}), null, "a fn no run took");
});

test("started() keeps each fn's own value", () => {
  const { Fake } = fakeClass();
  const hook = createHook();
  const t = new (hook.hooked(Fake))();
  const a = () => {};
  const b = () => {};
  hook.set(a);
  t.start?.(run(0.4));
  t.end?.();
  hook.set(b);
  t.start?.(run(0.7));
  assert.equal(hook.started(a), 0.4);
  assert.equal(hook.started(b), 0.7);
});
