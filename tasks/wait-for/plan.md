# `deck.waitFor(promise)`

Status: done (2026-12-18). Checked in Chrome with HTML-in-Canvas; the fallback is not checked.

Let a script hold `deck.ready` until its own work is done.

Use case: fec2026 draws a glass title and a VFX logo after the deck scripts
have run. `deck.ready` does not know about them, so the loader and `glide pdf`
would fire too early. Today each effect marks its element with
`data-*-ready="pending" | "ready" | "fallback"`, `settled.mjs` watches those
attributes with a MutationObserver, and `loader.mjs` waits for
`deck.ready` and then for `settled`. In print mode `title-glass.mjs` returns
a promise from its default export to get the same wait.

## Spec

```ts
interface Deck {
  /** Hold `deck.ready` until `promise` settles. Does nothing once the deck is ready. */
  waitFor(promise: Promise<unknown>): void;
}
```

```js
export default function (deck) {
  deck.mount("img.vfx-logo", (img) => {
    const loaded = load(img);     // async set-up
    deck.waitFor(loaded);
    return () => { /* cleanup */ };
  });
}
```

- `deck.ready` resolves once every promise given so far has settled.
- A rejected promise counts as settled, like a broken image. glide does not
  log it; the caller owns its errors.
- After `deck.ready` has resolved (or the deck is destroyed), `waitFor` does
  nothing. So a `deck.mount` function can call it on every mount.
- A call made while glide is finishing still counts. Today glide waits for its
  list, then for fonts, then two frames. With `waitFor`, it checks again after
  each of those stages and starts over if a new promise came in. Example: a
  font load makes an effect capture again, and that capture calls `waitFor`.
- No timeout in the runtime. A promise that never settles holds `deck.ready`
  forever. `glide pdf` already prints after 30s with a warning.
- Works in print mode (`?print`, `glide pdf`): the print deck has a real
  `waitFor`. `deck.mount` still does nothing there, so a script that draws
  into the print view calls `waitFor` by hand.
- The ⌘P print view inside a live deck has its own `ready`; `waitFor` does not
  touch it.
- Slide scripts can call `glide.waitFor(...)` too (the bound `glide` inherits
  it). It only matters for the first slide, before the deck is ready.

Not in this task:

- `deck.mount` does not wait for the promise its `fn` returns. That promise
  carries the cleanup; waiting is opt-in with `waitFor`.
- No lock on navigation before `deck.ready`. fec2026 keeps its own key block
  in `loader.mjs`.

## Steps

### glide

1. `ready.ts`:
   - `ReadyState.add(promise)`: add a wait; no-op unless pending.
   - `when()` keeps its signature. It loops: wait for all known promises;
     fonts; frame; frame; if `add` was called since the loop began, go again;
     else mark ready.
   - Keep the abort and "failures count as settled" behavior.
2. `deck.ts`: `waitFor` on the `Deck` type, on the live deck and on the print
   deck (both call `ready.add`).
3. Tests:
   - `test/ready.test.ts` (it injects `frame`): a wait added before `when`;
     one added while the first list is pending; one added during the frames;
     a rejected one; one added after ready (no effect); abort.
   - e2e (`test/e2e/mount.md` or a new small deck): a deck script calls
     `deck.waitFor(p)`; `data-glide-ready` is not set until the test resolves
     `p`.
4. Docs: README "Ready" (the list of what it waits for, plus `waitFor`),
   "Deck scripts" (point to it next to the async default export), the deck
   member list in "As a library", `docs/scripts.md`, CHANGELOG.

### fec2026 (second PR, merge right after)

- `vfx-logo.mjs`: `deck.waitFor(load(...))`; drop `data-vfx-ready`.
- `title-glass.mjs`: each title capture calls `deck.waitFor` with a promise
  that settles when that capture is drawn, fails, or is aborted. Drop
  `data-title-ready`, unless CSS or another script reads it (check
  `a1-docs.css`; `data-title-captured` stays). In print mode, replace
  `titleSettled(deck.el).then(() => cleanup)` with `waitFor` and return
  `cleanup`.
- `loader.mjs`: wait for `deck.ready` only.
- Delete `settled.mjs` and its `scripts:` entry in `slide.md`.
- Check in the browser: the loader hides only after the title and the logo are
  drawn (open on slide 1 and on the logo slide); `glide pdf` has the title.

## Open

- A re-capture after `deck.ready` (resize, late font) is not waited for by
  anything. Same as today: `settled.mjs` only matters before the loader hides.
