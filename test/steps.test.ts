import { test } from "node:test";
import assert from "node:assert/strict";
import { changedSteps, formatHash, parseHash, parseStep, stepCount, stepNumbers } from "../src/runtime/steps.ts";

test("stepNumbers: auto and explicit", () => {
  assert.deepEqual(stepNumbers([]), []);
  assert.deepEqual(stepNumbers(["", "", ""]), [1, 2, 3]);
  assert.deepEqual(stepNumbers([null, "3", "", "3", "1", ""]), [1, 3, 4, 3, 1, 2]);
  assert.deepEqual(stepNumbers([" 2 ", ""]), [2, 3]);
});

test("stepNumbers: values without a step number count as auto", () => {
  assert.deepEqual(stepNumbers(["abc", "0", "-1", "1.5", "2e0", "glitch 0.6s"]), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(stepNumbers(["2 swipe up", "", "0.5s", "2 tile hex 8 0.4s"]), [2, 3, 4, 2]);
});

test("parseStep", () => {
  assert.deepEqual(parseStep(null), {});
  assert.deepEqual(parseStep(""), {});
  assert.deepEqual(parseStep("   "), {});
  assert.deepEqual(parseStep("3"), { step: 3 });
  assert.deepEqual(parseStep("glitch"), { transition: "glitch" });
  assert.deepEqual(parseStep("2 swipe up"), { step: 2, transition: "swipe up" });
  assert.deepEqual(parseStep("glitch 0.6s"), { transition: "glitch", duration: 0.6 });
  assert.deepEqual(parseStep(" 2  tile hex 8   0.4s "), { step: 2, transition: "tile hex 8", duration: 0.4 });
  assert.deepEqual(parseStep("0.5s"), { duration: 0.5 });
  assert.deepEqual(parseStep(".5s"), { duration: 0.5 });
  assert.deepEqual(parseStep("1s"), { duration: 1 });
  assert.deepEqual(parseStep("2 1s"), { step: 2, duration: 1 });
});

test("parseStep edges", () => {
  // `0` takes the number slot but means auto.
  assert.deepEqual(parseStep("0"), {});
  assert.deepEqual(parseStep("0 glitch"), { transition: "glitch" });
  assert.deepEqual(parseStep("abc"), { transition: "abc" });
  assert.deepEqual(parseStep("1.5"), { transition: "1.5" });
  assert.deepEqual(parseStep("-1"), { transition: "-1" });
  assert.deepEqual(parseStep("glitch 0.6"), { transition: "glitch 0.6" });
  assert.deepEqual(parseStep("glitch s"), { transition: "glitch s" });
});

test("stepCount", () => {
  assert.equal(stepCount([]), 0);
  assert.equal(stepCount([1, 3, 2]), 3);
});

test("parseHash", () => {
  assert.deepEqual(parseHash("#3"), { slide: 2, step: 0 });
  assert.deepEqual(parseHash("#3.2"), { slide: 2, step: 2 });
  assert.deepEqual(parseHash("#3.0"), { slide: 2, step: 0 });
  assert.equal(parseHash(""), null);
  assert.equal(parseHash("#"), null);
  assert.equal(parseHash("#abc"), null);
  assert.equal(parseHash("#3."), null);
  assert.equal(parseHash("#3.2.1"), null);
});

test("formatHash round-trips", () => {
  assert.equal(formatHash(2, 0), "#3");
  assert.equal(formatHash(2, 2), "#3.2");
  for (const h of ["#1", "#3", "#3.2", "#10.11"]) {
    const p = parseHash(h)!;
    assert.equal(formatHash(p.slide, p.step), h);
  }
});

test("changedSteps", () => {
  const nums = [1, 2, 2, 3, 1];
  assert.deepEqual(changedSteps(nums, 0, 1), [0, 4]);
  assert.deepEqual(changedSteps(nums, 1, 2), [1, 2]);
  assert.deepEqual(changedSteps(nums, 2, 1), [1, 2]);
  assert.deepEqual(changedSteps(nums, 3, 0), [0, 1, 2, 3, 4]);
  assert.deepEqual(changedSteps(nums, 2, 2), []);
});
