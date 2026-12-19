# `deck.mount(selector, fn)`

Status: done (2026-12-18). Checked in Chrome with HTML-in-Canvas; the fallback is not checked.

One API to set up an element when its slide mounts and clean it up when the
slide unmounts. It replaces `glide:mount`, `glide:unmount`,
`Glide.onUnmount()` and `Glide.currentSlide()`.

Use case: fec2026 has the same boilerplate in six deck scripts: listen for
`glide:mount`, search the document, skip `[data-glide-clone]`, keep a Map so
nothing mounts twice, add a `glide:unmount` listener per element, and call the
set-up once by hand for the first slide.

## Why not the other ideas

- `deck.on("mount")` + `deck.on("unmount")`: works, but each script needs a
  Map to hand the cleanup from one listener to the other.
- Custom Elements / MutationObserver: no glide API, but the script sees
  glide's clones and moves, and writes more code than today.
- Keep `Glide.onUnmount()`: it attaches to "the slide mounted last", so a
  module script that loads late attaches to the wrong slide.

## Spec

```ts
type MountContext = {
  /** The <section> the element is in. */
  slide: HTMLElement;
  /** Its slide number, for `deck.slides[index]`. */
  index: number;
};
type Cleanup = () => void;

interface Deck {
  mount<E extends Element = HTMLElement>(
    selector: string,
    fn: (el: E, ctx: MountContext) => void | Cleanup | Promise<void | Cleanup>,
  ): () => void;
}
```

```js
// Deck script: every slide.
export default function (deck) {
  deck.mount("img.vfx-logo", (img, { slide }) => {
    const vfx = new VFX({ wrapper: slide });
    return () => vfx.destroy();
  });
}
```

```html
<!-- Slide script: this slide only. -->
<canvas id="c"></canvas>
<script>
  glide.mount("#c", (canvas) => {
    let raf = requestAnimationFrame(function loop() { /* draw */ raf = requestAnimationFrame(loop); });
    return () => cancelAnimationFrame(raf);
  });
</script>
```

### What `fn` gets

- glide calls `fn` once for each element in the slide that matches `selector`,
  in document order. The `<section>` itself can match (`.slide`), for work on
  the whole slide or a cleanup with no element.
- It searches the mounted `<section>` only, so clones are never matched.
- Elements added later (by a script) are not matched. One search per mount.
- The function `fn` returns runs when that slide unmounts, before its DOM is
  removed. If `fn` returns a promise, its value is the cleanup; if the slide
  is gone by then, the cleanup runs at once.
- An `fn` or cleanup that throws is logged and does not stop the others.

### How long a registration lives

A registration lives as long as the script that made it.

| Called from | Runs | Applies to | Ends |
|---|---|---|---|
| Deck script (`script:`), template script, library code | once | every slide | `deck.destroy()`, or the returned function |
| Inline `<script>` in a slide | on every mount | that mount of that slide | when the slide unmounts |
| `<script src>` in a slide | once per page | every slide (same as a deck script) | `deck.destroy()` |

- A deck-wide registration also applies to the slide on screen when it is
  made. So a deck script needs no call by hand for the first slide.
- The returned function removes the registration and runs the cleanups of the
  elements that are mounted now.

### Slide scripts: the bound `glide`

glide already copies and rewrites each inline slide script before it runs
(`scripts.ts`). It adds one line that puts a `glide` bound to this mount in
the script's scope:

```js
{                                   // classic: the block glide already adds
const glide = __glideScope(12);     // added
/* the script */
}
```

```js
const glide = __glideScope(12);     // module: one line before the imports
/* the script */
```

- The bound `glide` is `Object.create(deck)` with `mount` replaced. Every
  other member (`next()`, `current`, `on()`, ...) is the deck's own.
- It is bound to the `<section>` element, not the slide number. Leave slide 5
  and come back: that is a new section with its own scripts.
- Its `mount` first checks that its section is still the mounted one. If not,
  it does nothing: no registration, no `fn` call. So a module that loads after
  the slide is gone (5 → 6, then 5's script runs) is ignored. The same holds
  after `await` or `setTimeout`.
- It searches its own section only.
- `window.glide.mount(...)` in a slide script is deck-wide and adds a
  registration on every mount. The README says to write `glide.mount(...)`.
- `__glideScope(id)` is a private global. For an id that is gone it returns a
  bound deck whose `mount` does nothing, so the entry can be dropped at unmount.

### Order

- Mount: section in the DOM → deck-wide `fn`s (sync, so before the slide is
  captured) → slide scripts start → `transition` → `change`.
- Unmount: cleanups in the order they were added → DOM removed.
- `deck.destroy()`: cleanups of the mounted slide, then all registrations go.
- With a transition, the old slide unmounts after its last frame is captured
  (as today).
- A parked slide that moves between the GPU stage and the plain-DOM layer does
  not unmount.

### Print

Not called in print views (`?print`, `glide pdf`, ⌘P), like slide scripts
today. Deck scripts that draw into the print view keep doing it by hand. A
print hook is a separate task.

## Not in this task

- An `AbortSignal` in `ctx` that aborts at unmount. Not needed now.

## Removed

- `glide:mount`, `glide:unmount` (DOM events).
- `Glide.onUnmount()`, `Glide.currentSlide()`, and the `onUnmount` /
  `currentSlide` exports of the npm package.

Kept: `deck.currentSlide`, `deck.on("transition" | "change" | "step")`.

v2 is not released, so no deprecation period.

## Steps

### glide

1. `deck.ts`: build the `deck` object before the first `go()`. Today the first
   slide's scripts run inside `run()` before `deck` exists, so the bound
   `glide` could not be made.
2. `scripts.ts`:
   - `mountScripts(section, scopeId)` adds the `__glideScope` line to inline
     classic and module scripts.
   - Drop `current`, `currentSlide()`, `onUnmount()`, the `glide:unmount` event.
   - Keep per-section cleanups; `unmountScripts` runs them.
3. `deck.ts`:
   - `deck.mount()`: list of deck-wide registrations; apply in `mountSlide`
     right after the section is in the DOM, and at registration to `mounted`.
   - `mountIn(section, selector, fn)` shared by both kinds: check
     `section === mounted`, search, call, store cleanups.
   - `__glideScope` registry (id → bound deck); drop the entry at unmount.
   - Remove the `glide:mount` dispatch.
   - Print deck stub: `mount` is a no-op that returns a no-op.
4. `index.ts`: drop the two exports, export `MountContext`.
5. Tests:
   - unit: the rewrite of classic and module scripts.
   - e2e: deck-wide `fn` runs on the first slide and on each mount; cleanup
     runs once per mount; a slide-script `mount` is gone after leaving; a slow
     module that runs after leaving does nothing; fast A → B → A leaves no
     live registration behind.
6. Docs: README (Scripts, Deck scripts, Events order, library section),
   `docs/scripts.md`, `docs/index.md`, `examples/demo2.md`, CHANGELOG.

### fec2026 (second PR, merge right after)

- `vfx-logo.mjs`, `title-glass.mjs`, `ending.mjs`: `deck.mount(selector, …)`;
  drop `mountAll`, the `active` Maps where they only track mounts, the clone
  checks and the `glide:unmount` listeners.
- `section-backgrounds.mjs`: `deck.mount(".slide", …)` for the
  `data-background-scene` tag.
- `section-label.mjs`: drop the one-shot `glide:mount` listener.
- `settled.mjs`: drop the `[data-glide-clone]` filter if nothing else needs it.
- The fec2026 deploy builds glide from `main`, so merge both PRs together.

## Open

- Deck-wide `fn`s run before slide scripts. If a deck script needs an element
  a slide script creates, it will not find it. No such case in fec2026.
