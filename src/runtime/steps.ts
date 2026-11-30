export type StepValue = { step?: number; transition?: string; duration?: number };

/**
 * Parse a `data-step` value: `[N] [NAME ARGS...] [Ds]`, e.g. `2 swipe up 0.4s`.
 * - First token, if all digits: the step number. `0` means auto (the token is dropped).
 * - Last token like `0.6s`, `.5s`, `1s`: duration in seconds.
 * - Tokens left over: the transition, same syntax as `<!-- transition: -->`.
 */
export function parseStep(value: string | null): StepValue {
  const tokens = (value ?? "").trim().split(/\s+/).filter((t) => t !== "");
  const out: StepValue = {};
  if (tokens.length > 0 && /^\d+$/.test(tokens[0])) {
    const n = Number(tokens.shift());
    if (n > 0) {
      out.step = n;
    }
  }
  const last = tokens.at(-1);
  if (last !== undefined && /^\d*\.?\d+s$/.test(last)) {
    out.duration = Number(last.slice(0, -1));
    tokens.pop();
  }
  if (tokens.length > 0) {
    out.transition = tokens.join(" ");
  }
  return out;
}

/**
 * Step numbers for `data-step` values in document order. A value without a
 * step number is auto: the previous element's step + 1, or 1 for the first.
 */
export function stepNumbers(values: (string | null)[]): number[] {
  let prev = 0;
  return values.map((v) => {
    prev = parseStep(v).step ?? prev + 1;
    return prev;
  });
}

/** Step count: the largest step number, or 0 when there are none. */
export function stepCount(numbers: number[]): number {
  return numbers.reduce((a, b) => Math.max(a, b), 0);
}

/**
 * `#3` -> `{ slide: 2, step: 0 }`, `#3.2` -> `{ slide: 2, step: 2 }`.
 * Slide is 0-based like `readHash`; the caller clamps it. Null if no match.
 */
export function parseHash(hash: string): { slide: number; step: number } | null {
  const m = hash.match(/^#(\d+)(?:\.(\d+))?$/);
  return m ? { slide: Number(m[1]) - 1, step: m[2] === undefined ? 0 : Number(m[2]) } : null;
}

/** Inverse of `parseHash`: `#N` at step 0, else `#N.S`. */
export function formatHash(slide: number, step: number): string {
  return step > 0 ? `#${slide + 1}.${step}` : `#${slide + 1}`;
}

/** Indices of the elements whose shown state differs between step `from` and step `to`. */
export function changedSteps(numbers: number[], from: number, to: number): number[] {
  const out: number[] = [];
  numbers.forEach((n, k) => {
    if (n <= from !== n <= to) {
      out.push(k);
    }
  });
  return out;
}
