# Deck events (`deck.on`)

Status: done (2026-12-13). Checked in Chrome 159 with HTML-in-Canvas; the fallback is not checked.

Let deck scripts follow slide changes and transitions without private hooks.
Use case: fec2026 keeps a shared background outside the slides and moves it
in sync with the transition. Today it re-implements glide's rules
(`resolveTransitionDuration`, `connectBackgroundTransition`) and searches the
DOM for the current slide in three files.

glide will not own background layers. It only tells scripts what it is doing.

## Survey (2026-12-13)

- reveal.js, Flickity, Embla, Swiper: instance `.on()`. One event when the
  slide changes, another when the motion ends (`slidetransitionend`, `settle`).
  None documents what the end event does with no animation.
- Slidev, Marp: transitions are CSS (Vue Transition, View Transition API);
  no JS event for their start or end.
- View Transition API: `ready` (animation about to start), `finished`.
  Vue `<Transition>`: `before-enter`, `enter`, `after-enter`.
- "before" events exist where a script can cancel (Navigation API `navigate`,
  Bespoke.js `next`). glide has no such use, so no `beforeChange`.

## Spec

### `deck.on(name, fn)`

Returns a function that removes the listener. `deck.destroy()` removes all.
A listener that throws is logged and does not stop the others.

| name | when | detail |
|---|---|---|
| `transition` | The animation of a slide change starts. Not on a cut. | `{ from, to, direction, name, duration, ease, reverse }` |
| `change` | The new slide is the only one shown: when the transition ends, or right away on a cut. | `{ from, to, direction, step }` |
| `step` | A step shows or hides. | `{ slide, from, to, direction }` |

```ts
export type TransitionDetail = {
  from: number;
  to: number;
  direction: Direction;
  /** Registered name after aliases and `transitionDefs`, e.g. `swipe`. */
  name: string;
  /** Seconds. */
  duration: number;
  /** A custom class can set its own ease function. */
  ease: "smoothstep" | "linear" | ((x: number) => number);
  /** True when the transition plays backwards (back with no `back` transition). */
  reverse: boolean;
};
```

Rules:

- With a transition: `glide:mount` → `transition` → `change`.
  Cut (`none`, `duration: 0`, `gpu: false`, `--no-gpu`, reduced motion, a
  shader that fails to load): `glide:mount` → `change`.
- Fast keys, A → B → C while B is still animating: `transition`(B), then
  `transition`(C) or nothing if C is a cut, then `change`(C). No `change` for B.
  So a transition is over at the next `transition` or `change`.
- `change.from` is the slide of the last `change` (the start slide before the
  first one). In the case above it is A.
- Every burst of navigation ends in one `change`. A → B → A fast gives
  `change` with `from === to` (A); `direction` is then the last move's.
- `change.step` is `deck.step` when it fires.
- `deck.current` and the hash change before either event, as today.
- A shader that fails to compile (not: fails to load) fires `transition`,
  then `change` right away: vfx-js cuts in the first frame, after `update()`.
- The first slide fires nothing; use `deck.ready`.
- Step transitions fire only `step`.
- The fallback (no HTML-in-Canvas) fires the same events.
- Print mode: `on()` works but nothing fires.
- No progress event. A script computes progress from `duration` and `ease`.

### DOM events

- Removed: `glide:change`, `glide:step`, `glide:ready`. Nothing is released,
  so no alias. `deck.ready`, `#glide[data-ready]` and
  `<html data-glide-ready>` stay.
- Kept: `glide:mount` / `glide:unmount` on the `<section>` (per-slide, used by
  slide scripts).

`change` now fires later than `glide:change` did (end of the transition, not
the key press). Code that wants the new slide's DOM early uses `glide:mount`;
code that animates with the transition uses `transition`.

### `deck.currentSlide`

`readonly currentSlide: HTMLElement | null`: the mounted `<section>`, never a
clone. Inside `transition` and `change` it is the new slide. In print mode it
is `null`. `Glide.currentSlide()` (the slide whose scripts are running) stays.

## Design

- `events.ts`: a small typed emitter (`on`, `emit`, `clear`) over
  `DeckEvents = { transition: TransitionDetail; change: ChangeDetail; step: StepDetail }`.
  `deck.ts` owns it and exposes `on`. `emit` stays internal; `stage.ts` gets it
  as an argument.
- `change`: `go()` already has the right spot. With a swap handler, fire in
  the `.finally()` next to `applyOverlayTheme()`, under the same
  `current === to` check (this is what drops B above). Without one, fire after
  `ctx.mount()`. Keep `lastChanged` for `from`.
- `step`: replace the `dispatchEvent` in `setStep`.
- `transition`: vfx-js runs a transition in this order (read in
  `@vfx-js/core` 1.7.0 `transition/transition.js`): snapshot the old slide,
  `start(run)` on the transition object, the mount callback, wait for media
  and the new capture, then animate. So `start()` is too early. While the old
  content is held vfx-js does not call `update()`; the first `update()` is the
  first animated frame. Hook that:
  - `hooked(cls)` returns `class extends cls`. `start()` takes the callback
    from a slot and keeps `run.duration`; the first `update()` calls it once;
    `end()` drops it. All three call the parent. Cache per class in a
    `WeakMap`, so vfx-js keeps reusing its instance.
  - The subclass declares no `ease` / `name` / `overflow` fields (a field
    declaration would reset the parent's value).
  - The swap handler fills the slot before `transition.run()` and clears it
    after.
  - `ease` is `t.ease`, else `this.ease`, else `"smoothstep"` (what vfx-js uses).
  - No `update()` on reduced motion, `duration: 0`, or a run replaced before
    it animates, so nothing fires there.
  - Step runs use `Region`, not `hooked()`, so they stay silent.

## Steps

1. Done. Spike by reading vfx-js: `start()` runs before the mount, so emit
   from the first `update()` (see Design). The fallback uses the same code.
2. `events.ts` + `test/events.test.ts`: unsubscribe, `clear`, a throwing
   listener.
3. `change` and `step` through the emitter in `deck.ts`; remove the three DOM
   events; `deck.on` and `deck.currentSlide` on the live and print deck
   objects; export `TransitionDetail` and `DeckEvents` from `index.ts`.
4. `transitions/hooked.ts` + `test/hooked.test.ts` (parent methods still
   run, one call per run, class cache); wire into the swap handler in `stage.ts`.
5. Docs: README ("Ready", "Steps", "Deck scripts" with a background-sync
   example, "As a library"), `docs/template.md`, `examples/template.html`,
   CHANGELOG.
6. Check by hand in Chrome 157+ and in the fallback: forward, back, fast
   repeated keys, cut slides, steps.

## Out of scope

- Background layer slot, `<!-- background: -->`, print still hook.
- An event when the new slide enters the DOM (deck-level; `glide:mount`
  covers it), `beforeChange`, step transition events.
- Letting a `transition` listener return a cleanup function.
- A hook for custom transition classes after the new slide mounts, and a
  default duration in `registerTransition`. Decide after reading fec2026
  again: the events may make both unnecessary.
