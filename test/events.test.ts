import { test } from "node:test";
import assert from "node:assert/strict";
import { createEmitter } from "../src/runtime/events.ts";

type Events = { a: number; b: string };

test("emit calls listeners in the order they were added, with the detail", () => {
  const em = createEmitter<Events>();
  const calls: string[] = [];
  em.on("a", (n) => calls.push(`1:${n}`));
  em.on("a", (n) => calls.push(`2:${n}`));
  em.on("b", (s) => calls.push(`b:${s}`));
  em.emit("a", 7);
  assert.deepEqual(calls, ["1:7", "2:7"]);
  em.emit("b", "x");
  assert.deepEqual(calls, ["1:7", "2:7", "b:x"]);
});

test("emit with no listeners does nothing", () => {
  const em = createEmitter<Events>();
  em.emit("a", 1);
});

test("the returned function removes the listener; calling it twice is harmless", () => {
  const em = createEmitter<Events>();
  const calls: number[] = [];
  const off = em.on("a", (n) => calls.push(n));
  em.on("a", (n) => calls.push(n * 10));
  em.emit("a", 1);
  off();
  off();
  em.emit("a", 2);
  assert.deepEqual(calls, [1, 10, 20]);
});

test("the same fn added twice is called once and removed by either unsubscribe", () => {
  const em = createEmitter<Events>();
  const calls: number[] = [];
  const fn = (n: number) => calls.push(n);
  em.on("a", fn);
  const off = em.on("a", fn);
  em.emit("a", 1);
  off();
  em.emit("a", 2);
  assert.deepEqual(calls, [1]);
});

test("clear removes all listeners and on still works after it", () => {
  const em = createEmitter<Events>();
  const calls: string[] = [];
  em.on("a", () => calls.push("a"));
  em.on("b", () => calls.push("b"));
  em.clear();
  em.emit("a", 1);
  em.emit("b", "x");
  assert.equal(calls.length, 0);
  em.on("a", (n) => calls.push(`a${n}`));
  em.emit("a", 2);
  assert.deepEqual(calls, ["a2"]);
});

test("a throwing listener is logged and the others still run", (t) => {
  const errors: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => errors.push(args));
  const em = createEmitter<Events>();
  const calls: number[] = [];
  const boom = new Error("boom");
  em.on("a", () => {
    throw boom;
  });
  em.on("a", (n) => calls.push(n));
  em.emit("a", 3);
  assert.deepEqual(calls, [3]);
  assert.equal(errors.length, 1);
  assert.ok(errors[0].includes(boom));
});

test("removing or adding listeners during emit does not break the loop", () => {
  const em = createEmitter<Events>();
  const calls: string[] = [];
  const late = () => calls.push("late");
  const offFirst = em.on("a", () => {
    calls.push("first");
    offFirst();
    offSecond();
    em.on("a", late);
  });
  const offSecond = em.on("a", () => calls.push("second"));
  em.on("a", () => calls.push("third"));

  // The copy keeps this round as it started.
  em.emit("a", 1);
  assert.deepEqual(calls, ["first", "second", "third"]);

  // Next round: first and second are gone, late was added.
  calls.length = 0;
  em.emit("a", 2);
  assert.deepEqual(calls, ["third", "late"]);
});
