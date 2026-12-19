# `--glide-duration`

Status: done (2026-12-19). Checked in Chrome with HTML-in-Canvas; the fallback is not checked.

Give CSS the duration of the slide transition, so a deck can fade things
outside the slide (the section label, a frame) in step with it, with no deck
script.

Use case: fec2026 hides the section label on section title slides. It fades
out over the first half of the transition and in over the second half. CSS can
pick the slides (`#glide:has(.slide.layout-center)`), but not the duration, so
the deck needs `section-label.mjs` to copy `e.duration` from
`deck.on("transition")` into a CSS variable.

## Spec

glide sets `--glide-duration` on `#glide`:

- **Before the new slide goes into the DOM**: the duration of the transition
  that is about to play, e.g. `2.5s`. `0s` for a cut (`none`, `duration: 0`,
  `gpu: false`, `--no-gpu`, reduced motion, a seek bar drag, a shader that
  fails to load, no GPU stage).
- **At `change`** (the new slide is the only one shown): back to `0s`.
- From the start it is `0s`, so `var(--glide-duration)` needs no fallback.
- Not set in print mode.
- Steps (`data-step`) do not change it.

```css
#overlay .section-label {
  --half: calc(var(--glide-duration) / 2);
  transition: opacity var(--half) ease var(--half);   /* in: second half */
}
#glide:has(.slide.layout-center) #overlay .section-label {
  opacity: 0;
  transition: opacity var(--half) ease 0s;            /* out: first half */
}
```

Why before the DOM change: a CSS transition takes its duration at the moment
the value changes. `:has(.slide.x)` flips when the new section is inserted,
so the variable must already hold the new duration then. Both land in the same
style update.

Known limit: the CSS transition starts when the slide is inserted. The GPU
animation starts once the new slide is captured, 2–3 frames later (32–73 ms
measured on fec2026). So CSS runs that much ahead. See "Later".

Fast keys: every insert sets the variable again; the last `change` resets it.
A swap that was overtaken and does not insert its slide must not set it.

## Steps

### glide

1. `stage.ts` / `deck.ts`: set the variable right before the insert on every
   path, and reset it at `change`.
   - Animated path: inside the callback given to `transition.run`, right
     before `ctx.mount()`.
   - Cut path in `stage.ts`, and the no-swap-handler path in `deck.ts`: `0s`.
   - Check what duration the animation really uses (the `transition` event's
     `duration` comes from a hook: can it differ from the `duration` the swap
     handler computed?) and set the same value.
   - Check reduced motion: if the animated path can run with no animation,
     the variable must be `0s` there.
   - Simplest shape: `SwapContext.mount(duration = 0)` sets the variable, then
     mounts, and does neither when the swap was overtaken. Use it if it fits.
2. Tests (e2e, a small deck): read the variable inside a deck-wide
   `deck.mount(".slide", …)` function (it runs right after the insert): it is
   the transition's duration on an animated change and `0s` on a
   `transition: none` slide; it is `0s` after `change`, and at start.
3. Docs: README "Styling outside the slide" (the variable, the recipe above,
   the 2–3 frame lead), CHANGELOG.

### fec2026 (second PR)

fec2026 `main` hides the label with `:has()` and a fixed 0.3 s fade, with no
script (PR #7). PR #8 (restore the script) is open and becomes unneeded:
close it.

- `a1-docs.css`: the two rules above (`--half` from `--glide-duration`).
- Check in the browser: the label fades with long transitions
  (`graphics_entry`, 2.5 s) as it did with the script.

## Later (not in this task): start CSS with the GPU animation

To remove the 2–3 frame lead, glide can pause the CSS animations the swap
started and resume them when the GPU animation starts:

1. Before the insert: `before = new Set(glide.getAnimations({ subtree: true }))`.
2. Right after the insert: `glide.getAnimations({ subtree: true })` (this
   flushes style, so the new transitions exist). Keep those that are a
   `CSSTransition` or `CSSAnimation`, are not in `before`, and whose target is
   not inside `#stage` / `#stage-dom`. `pause()` them.
3. When the GPU animation starts (where `transition` is emitted): `play()`.
4. Overtaken or cancelled swap: `play()` what it paused.

Slide content keeps running: the slide is captured right after the insert.
Animations that were already running (hover, the seek bar) are in `before`.
A cut has nothing to pause. The deck's CSS does not change.
