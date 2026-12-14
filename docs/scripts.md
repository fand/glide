# Scripts guide

A deck can run JavaScript in two places:

- **Slide scripts**: a `<script>` inside a slide. It runs each time the slide shows.
- **Deck scripts**: files under `script:` in the frontmatter. They run once for the whole deck.

A runnable example is in [`examples/demo2.md`](../examples/demo2.md).

## Slide scripts

```html
<canvas id="c"></canvas>
<script>
  const slide = Glide.currentSlide(); // the <section> of this slide
  const ctx = slide.querySelector("#c").getContext("2d");
  let raf = requestAnimationFrame(function loop() {
    /* draw */
    raf = requestAnimationFrame(loop);
  });
  Glide.onUnmount(() => cancelAnimationFrame(raf));
</script>
```

glide builds a slide's DOM again each time the slide shows (a **mount**), and runs its scripts in document order.

- Inline scripts run on every mount.
- External scripts (`<script src>`) load once per page. Put per-mount code inline.
- A classic script waits for the external scripts above it. So `<script src="p5.js">` followed by an inline script works.
- Module scripts (`type="module"`) run when they are ready.
- A classic inline script runs inside a `{ }` block. Top-level `let` and `const` do not clash with the last mount. A `function` is not global; assign it to `window` if you need that.

Use these to find your slide and to clean up:

| API | Meaning |
| --- | --- |
| `Glide.currentSlide()` | The `<section>` of the slide whose scripts are running |
| `Glide.onUnmount(fn)` | Run `fn` when the slide leaves. Stop loops, call `p5.remove()`, ... |
| `glide:mount` event | Fires on the section after its scripts start |
| `glide:unmount` event | Fires on the section before it is removed |

With the npm package, import `currentSlide` and `onUnmount` instead of using `Glide`.

With a transition, the old slide is unmounted after its last frame has been captured.

Slide scripts do not run in print mode (`?print`, `⌘P`, `glide pdf`).

## Deck scripts

```yaml
script:
  - ./bg.js
  - ./bg-sync.mjs
```

Paths are relative to the md. Give one path or a list. The scripts run in order, after the deck is in the DOM, whatever slide opens first. They also run in print mode.

| File | How it runs |
| --- | --- |
| `.js` | A classic script. The deck is `window.glide`. |
| `.mjs` | A module. If the default export is a function, glide calls it with the deck. |

For a `.mjs` default export:

- Return a function to clean up. It runs on `deck.destroy()`.
- Return a promise (an `async` function) to make glide wait. The next script and `deck.ready` wait for it, and so does `glide pdf`. Use it for a WebGL scene, or a drawing that must be in the PDF. The promise's value is the cleanup function.

Limits:

- Module scripts do not load on `file://`. Serve the folder over http.
- `glide build` copies the script files, but not the files they `import`. See [Files a script imports](template.md#files-a-script-imports).

## Events

`deck.on(name, fn)` calls `fn(detail)` and returns a function that removes the listener. `deck.destroy()` removes them all.

| Name | When | Detail |
| --- | --- | --- |
| `transition` | The animation of a slide change starts. Not on a cut. | `{ from, to, direction, name, duration, ease, reverse }` |
| `change` | The new slide is the only one shown: when the transition ends, or right away on a cut. | `{ from, to, direction, step }` |
| `step` | A step shows or hides. | `{ slide, from, to, direction }` |

Fields of `transition`:

- `duration` is in seconds.
- `ease` is `"smoothstep"`, `"linear"` or a function from 0..1 progress to `t`.
- `reverse` is true when the transition plays backwards.
- `name` is the name after aliases and `transitionDefs`, e.g. `swipe`.

### Which event to use

- To move something with the transition, use `transition`.
- To act when the new slide has settled, use `change`.
- To reach the new slide's DOM early, use `glide:mount`.
- For the first slide, use `deck.ready`. No event fires for it.

`deck.currentSlide` is the `<section>` on screen. Inside `transition` and `change` it is the new slide.

### Order

- With a transition: the new slide mounts (`glide:mount`), then `transition`, then `change` when the animation ends.
- On a cut: `change` only. Cuts are `none`, `duration: 0`, `gpu: false`, `--no-gpu`, reduced motion, and a shader that fails to load.
- A shader that fails to compile gives `transition`, then `change` at once.
- `deck.current` and the hash change before either event. `change.step` is `deck.step` when it fires.

Fast keys:

- A new `transition` or a `change` ends the last transition.
- Every burst of key presses ends in one `change`. A → B → C gives `transition` (B), `transition` (C), then one `change` (C) with `from` = A.
- A → B → A gives a `change` with `from === to`.

Also:

- Nothing fires in print mode.
- A listener that throws is logged and does not stop the others.

## Example: move a background with the transitions

This deck script moves a shared background (`#bg`, outside the slides) in step with the transitions.

```js
// bg-sync.mjs
const ease = (e, x) => (typeof e === "function" ? e(x) : e === "linear" ? x : x * x * (3 - 2 * x));

/** @param {import("@fand/glide").Deck} deck */
export default function (deck) {
  const bg = document.getElementById("bg");
  let pos = deck.current;
  let raf = 0;
  const place = (p) => {
    pos = p;
    bg.style.transform = `translateX(${-p * 10}vw)`;
  };
  place(pos);
  const offs = [
    deck.on("transition", ({ to, duration, ease: e }) => {
      cancelAnimationFrame(raf);
      // Start from where the background is, so fast keys don't jump.
      const p0 = pos;
      const t0 = performance.now();
      const tick = (now) => {
        const x = Math.min((now - t0) / 1000 / duration, 1);
        place(p0 + (to - p0) * ease(e, x));
        if (x < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }),
    deck.on("change", ({ to }) => {
      cancelAnimationFrame(raf);
      place(to);
    }),
  ];
  return () => {
    cancelAnimationFrame(raf);
    for (const off of offs) off();
  };
}
```
