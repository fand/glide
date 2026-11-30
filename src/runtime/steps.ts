/**
 * Step numbers for `data-step` values in document order.
 * A positive integer is that step. Anything else (empty, `abc`, `0`, `-1`,
 * `1.5`) is auto: the previous element's step + 1, or 1 for the first.
 */
export function stepNumbers(values: (string | null)[]): number[] {
  let prev = 0;
  return values.map((v) => {
    const t = v?.trim() ?? "";
    prev = /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : prev + 1;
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
