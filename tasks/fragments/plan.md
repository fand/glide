# Fragments (steps)

Status: done (2026-11-30).

Show parts of a slide one by one, with GPU transitions only on those parts.

## Survey (2026-11-27)

- Slidev: `v-click` (attr / `<v-click>`), `<v-clicks>` for list items, `v-after`, `v-click.hide`,
  `at="+2"`, ranges. Classes + CSS transition. `$clicks` in components.
- Marp: only lists written with `*` / `1)` become fragments (`data-marpit-fragment`). Bespoke template shows them.
- reveal.js: `class="fragment fade-up"`, `data-fragment-index`, `<!-- .element: class="fragment" -->`.
- All three: next shows the next step first, then turns the page. Going back to a slide shows all its steps.

## Findings (prototype, 2026-11-30)

- Element-level `vfx.addTransition` inside the wrapped stage works but: a `<canvas>` inside an
  `opacity: 0` element leaks during the run (`redrawNestedCanvases` ignores ancestor opacity);
  a `visibility: hidden` element throws `No cached paint record for element`;
  an `inline-block` element turns full width while wrapped. Not used.
- Dropping `keepWrapped` blinks a WebGL canvas for one frame at each run start. Keep it.
- Used instead: run the stage's own transition handle with `Region` (`src/runtime/transitions/region.ts`).
  It rewrites a `ShaderTransition` body so it runs only inside given rects, each rect treated as the
  whole element. Outside the rects it shows the current content. Checked in Chrome 158 with
  Glitch / Swipe / Crossfade (`dev/region.html`): no errors, `visibility: hidden` works,
  no layout change, a video outside the rects keeps playing, reverse and several rects work.
- Limits: elements overlapping a rect get the effect too. `StagedTransition` presets
  (`datamosh`, `jpeg_glitch`, `pixelsort`) can't be wrapped.

## Spec

Only an HTML attribute. No markdown sugar for now.

```html
<div data-step>...</div>
<img src="a.png" data-step="2 glitch 0.6s">
```

- `data-step="[N] [NAME ARGS...] [Ds]"`: the element is hidden until its step.
  - `N` (first token, all digits, > 0): that step. Same number = shown together.
    Without it: previous step element's step + 1 (document order). First one is 1. `0` = auto.
  - `Ds` (last token like `0.6s`): duration in seconds.
  - Tokens left over: the transition, same syntax as `<!-- transition: NAME ARGS -->`.
  - With several elements in one step, the first one (document order) that sets each wins.
- Front-matter defaults: `stepTransition` (default `crossfade`), `stepDuration` (default `0.3`).
- Hidden = `visibility: hidden`, so the layout does not move.
- Markdown inside an HTML block needs blank lines around it (CommonMark). Note this in the README.

Navigation:

- `next()`: show the next step if any, else go to the next slide (at step 0).
- `prev()`: hide the last shown step if any, else go to the previous slide with all steps shown.
- `goto(i)`, `Home` / `End`, `#N`: slide `i` at step 0.
- Hash: `#N` or `#N.S` (S = steps shown). Read on load and `hashchange`.
- Click / tap / swipe / Space go through `next()` / `prev()`, so they step too.
- Leaving a slide mid-step: the step run is dropped; the slide transition starts from what is on screen.

API:

- `deck.step` (steps shown on the current slide), `deck.steps` (step count).
- `glide:step` on the section, bubbling: `detail = { slide, from, to, direction }`.
- `glide:change` detail gets `step` (the step the new slide starts at).

Rendering:

- Region run when all hold: HIC capture is on, stage is wrapped, the slide is not `gpu: false`
  or parked, motion is not reduced, the transition is a `ShaderTransition`.
- Otherwise: switch visibility at once (no CSS animation for now).
- A `StagedTransition` given as step transition: warn once, use `crossfade`.
- Rects: `regionRects(stage, els)` before the change (hidden elements keep their box).
- Print (`?print`, `⌘P`, `glide pdf`): all steps shown.

## Plan

1. `parse.ts` / `frontmatter.ts`: `stepTransition`, `stepDuration`. Tests.
2. `steps.ts` (new): pure helpers, tested without DOM.
   - `stepNumbers(values: (string | null)[]): number[]` for the numbering rule.
   - `parseHash("#3.2")` → `{ slide: 2, step: 2 }`; `formatHash`.
3. `deck.ts`:
   - On mount, collect `[data-step]`, store numbers, set `data-step-shown` on shown elements.
     CSS: `.slide [data-step]:not([data-step-shown]) { visibility: hidden; }`.
   - `next` / `prev` / hash / `deck.step` / `deck.steps` / events as above.
   - `setStepHandler(fn)` like `setSwapHandler`: `ctx = { els, direction, apply() }`.
     Default handler calls `apply()`.
   - Print view: show all steps.
4. `stage.ts`: step handler runs `transition.run(apply, { transition: Region, params: { inner, rects }, duration, reverse })`
   when the rules above allow, else `apply()`. Resolve the name with `resolveTransition`.
   Share the `seq` guard with the swap handler.
5. `region.ts`: keep the prototype. Add a test that `wrapBody` keeps the body and defines `transition` once.
6. README: "Steps" section. `examples/demo2.md`: one slide with steps (list items + a glitch image).
7. Remove `dev/nested.html`, `dev/measure.html`, `dev/region.html`.

## Check

- `pnpm typecheck`, `pnpm test`.
- Chrome 158 (headless screencast, as in the prototype): demo2 step slide forward / back,
  `#N.S` reload, leaving mid-step, a parked slide with steps (instant), `--no-gpu`, `?print`.
- No blank or one-frame blink frames at step start / end.

## Deviations

- Deck defaults live on `ParsedDeck.stepDefaults` (`deck.step` is the steps shown).
- A step pressed mid-swap, before the new slide mounts, only changes state; the mount shows it without animation.
- `regionRects` grows a list item's rect to the left (1.5em) so an outside marker changes with the text.
- Steps also run on an unwrapped stage; the first run wraps it, like the swap handler.
- Transition and duration go in the `data-step` value (`data-step="2 glitch 0.6s"`) instead of
  separate `data-step-transition` / `data-step-duration` attributes.

## Later

- Markdown sugar: `<!-- steps -->` for lists, `::: step` container.
- Slide-level `<!-- step-transition: -->`.
- Hide-on-step (`v-click.hide`), CSS fallback animation.
