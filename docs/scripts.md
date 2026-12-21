# Scripts guide

A deck can run JavaScript in two places:

- **Slide scripts**: a `<script>` inside a slide. It runs each time the slide shows.
- **Deck scripts**: files under `script:` in the frontmatter. They run once for the whole deck.

A runnable example is in [`examples/demo2.md`](../examples/demo2.md).

## The glide object

Scripts talk to the deck through the glide object (type `Glide`):

| Where | How |
| --- | --- |
| Slide `<script>` | `glide`, for this mount of this slide |
| Deck script `.mjs` | The default export's argument |
| Deck script `.js`, template script | `window.glide` |
| Library | `run()` returns it |

It has `current`, `step`, `currentSlide`, `next()`, `prev()`, `goto(i)`, `on(name, fn)` ([events](#events)), `mount(selector, fn)`, `ready`, `waitFor(promise)` ([ready](#ready)) and `destroy()`. The full list is in the [API reference](https://amagi.dev/glide/).

### As a library

```js
import { run } from "@fand/glide";

const md = await fetch("./slide.md").then((r) => r.text());
const glide = run(md, { theme: "mocha", baseUrl: "./", transitions: true });
glide.next();
glide.on("change", ({ to }) => console.log("slide", to));
```

`run()` does not read `template:`; you write the page yourself. Pass `run(md, { embed: true })` for [embed mode](cli.md#embed-in-a-page).

## Slide scripts

```html
<canvas id="c"></canvas>
<script>
  glide.mount("#c", (canvas) => {
    const ctx = canvas.getContext("2d");
    let raf = requestAnimationFrame(function loop() {
      /* draw */
      raf = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(raf);
  });
</script>
```

glide builds a slide's DOM again each time the slide shows (a **mount**), and runs its scripts in document order.

- Inline scripts run on every mount.
- External scripts (`<script src>`) load once per page. Put per-mount code inline.
- A classic script waits for the external scripts above it. So `<script src="p5.js">` followed by an inline script works.
- Module scripts (`type="module"`) run when they are ready.
- A classic inline script runs inside a `{ }` block. Top-level `let` and `const` do not clash with the last mount. A `function` is not global; assign it to `window` if you need that.

### `glide.mount(selector, fn)`

An inline script (classic or module) gets a `glide` for this mount of this slide. It is the [glide object](#the-glide-object) (`glide.next()`, `glide.current`, `glide.on()`, ...) with its own `mount`.

- `fn(el, { slide, index })` runs once for each element in this slide that matches `selector`, in document order. `slide` is the `<section>`, `index` its slide number. `.slide` matches the section itself.
- The function `fn` returns runs when the slide leaves, before its DOM is removed. Stop loops, call `p5.remove()`, ...
- If `fn` returns a promise, its value is the cleanup. If the slide is gone by then, the cleanup runs at once.
- glide searches once per mount. Elements a script adds later are not matched.
- A script that runs after its slide is gone (a slow module, or code after `await`) gets a `mount` that does nothing.
- Write `glide.mount`, not `window.glide.mount`. `window.glide.mount` is deck-wide and adds a registration on every mount.
- Do not declare your own top-level `glide` in a slide script. It clashes with the one glide adds (SyntaxError).
- A `mount` in a `<script src>` file is deck-wide, since the file runs once per page.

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
| `.js` | A classic script. Use `window.glide`. |
| `.mjs` | A module. If the default export is a function, glide calls it with the glide object. |

For a `.mjs` default export:

- Return a function to clean up. It runs on `glide.destroy()`.
- Return a promise (an `async` function) to make glide wait. The next script and `glide.ready` wait for it, and so does `glide pdf`. Use it for a WebGL scene, or a drawing that must be in the PDF. The promise's value is the cleanup function.
- For work that starts later (e.g. inside `glide.mount`), use [`glide.waitFor(promise)`](#glidewaitforpromise).

### `glide.mount(selector, fn)`

Set up elements on every slide, and clean them up when the slide leaves:

```js
// logo.mjs
export default function (glide) {
  return glide.mount("img.logo", (img) => {
    const spin = img.animate([{ rotate: "0turn" }, { rotate: "1turn" }], { duration: 4000, iterations: Infinity });
    return () => spin.cancel();
  });
}
```

- It also applies to the slide on screen when it is made. The first slide needs no call by hand.
- It searches the mounted slide only, never glide's copies used for transitions.
- `fn` runs right after the slide is in the DOM, before the slide's scripts start, so it does not find elements a slide script creates.
- If `fn` returns a promise, `glide.ready` does not wait for it. Use [`glide.waitFor`](#glidewaitforpromise).
- It returns a function that removes the registration and runs the cleanups of the elements mounted now. Return it from the deck script to run it on `glide.destroy()`.
- An `fn` or cleanup that throws is logged and does not stop the others.
- It is not called in print views. A deck script that draws into the print view does it by hand.

A registration lives as long as the script that made it:

| Called from | Runs | Applies to | Ends |
| --- | --- | --- | --- |
| Deck script, template script, library code | once | every slide | `glide.destroy()`, or the returned function |
| Inline `<script>` in a slide | on every mount | that mount of that slide | when the slide unmounts |
| `<script src>` in a slide | once per page | every slide | `glide.destroy()` |

Limits:

- Module scripts do not load on `file://`. Serve the folder over http.
- `glide build` copies the script files and the local files they import, if they are inside the md's folder. See [Files a script imports](template.md#files-a-script-imports).

### `glide.waitFor(promise)`

Hold `glide.ready` (and `glide pdf`) until `promise` settles. Use it for work glide cannot see, e.g. an effect drawn after the deck scripts ran:

```js
export default function (glide) {
  return glide.mount("img.vfx-logo", (img) => {
    glide.waitFor(drawLogo(img));
    return () => clearLogo(img);
  });
}
```

- A rejected promise counts as settled. glide does not log it; your code owns its errors.
- Once the deck is ready (or destroyed), it does nothing. So a `glide.mount` function can call it on every mount.
- A call made while glide is finishing still counts. After the last fonts and frames, glide checks again and waits for any new promise.
- No timeout: a promise that never settles holds `glide.ready` forever. `glide pdf` prints after 30s anyway, with a warning.
- It works in print mode, where `glide.mount` does nothing: call it by hand there.
- A slide script can call `glide.waitFor(...)`. It only matters on the first slide, before the deck is ready.

## Ready

`glide.ready` is a promise that resolves once the first screen is complete:

- the `css:` stylesheet and fonts,
- the images (decoded) and videos (first frame) of the slide on screen. In print mode, every slide's. Lazy images and `preload="none"` videos are skipped, except in print mode,
- the [deck scripts](#deck-scripts), including the promises their default exports return,
- the GPU stage. Not in [embed mode](cli.md#embed-in-a-page), which starts it on the first input,
- the promises given to [`glide.waitFor(promise)`](#glidewaitforpromise).

A file that fails to load counts as done. Other slides' media is not waited for; glide preloads the images of the next and previous slides as you go.

When it resolves, glide sets `data-ready` on `#glide` (`#glide-print` in print mode) and `data-glide-ready="1"` on `<html>`.

```js
const glide = run(md);
await glide.ready;
document.getElementById("loading").remove();
```

If the deck is destroyed first, `glide.ready` rejects with an `AbortError`. The rejection is marked as handled, so a page that never uses `glide.ready` sees no error.

## Events

`glide.on(name, fn)` calls `fn(detail)` and returns a function that removes the listener. `glide.destroy()` removes them all.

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

- To move something with the transition, use `transition`. CSS that only needs the duration can use `--glide-duration` on `#glide`, with no script (see [`--glide-duration`](markdown.md#--glide-duration)).
- To act when the new slide has settled, use `change`.
- To set up the new slide's DOM early, use `glide.mount`.
- For the first slide, use `glide.ready`. No event fires for it.

`glide.currentSlide` is the `<section>` on screen. Inside `transition` and `change` it is the new slide.

### Order

- With a transition: the new slide mounts (deck-wide `mount` functions run, then its scripts start), then `transition`, then `change` when the animation ends.
- On a cut: `change` only. Cuts are `none`, `duration: 0`, `gpu: false`, `--no-gpu`, reduced motion, and a shader that fails to load.
- A shader that fails to compile gives `transition`, then `change` at once.
- `glide.current` and the hash change before either event. `change.step` is `glide.step` when it fires.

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

/** @param {import("@fand/glide").Glide} glide */
export default function (glide) {
  const bg = document.getElementById("bg");
  let pos = glide.current;
  let raf = 0;
  const place = (p) => {
    pos = p;
    bg.style.transform = `translateX(${-p * 10}vw)`;
  };
  place(pos);
  const offs = [
    glide.on("transition", ({ to, duration, ease: e }) => {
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
    glide.on("change", ({ to }) => {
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
