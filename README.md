<img align="center" src="https://raw.githubusercontent.com/fand/glide/main/build/glide_banner_for_readme.png"/>


# GLIDE

Markdown slideshow with GPU transitions.

*NOTE: v2 is a rewrite as a plain web app.*

## Install

```
$ npm i -g @fand/glide
```

Requirements:

- Node.js 20+ for the CLI.
- Browser: GPU transitions need Chrome 157+ (HTML-in-Canvas). Other browsers use a slower fallback; `--no-gpu` turns transitions off.

## Usage

```
$ glide slide.md                 # dev server with live reload (opens the browser)
$ glide build -o out slide.md    # static HTML in ./out
$ glide pdf slide.md             # PDF in ./slide.pdf (needs Chrome)
```

Options:

- `-p, --port <n>`: dev server port (default `3000`)
- `--host`: listen on all interfaces
- `--no-open`: do not open the browser
- `--no-gpu`: turn off WebGL transitions
- `-t, --theme <name>`: theme (beats the frontmatter)
- `-o, --out <path>`: build output dir (default `./out`), or the PDF file for `glide pdf` (default `./<name>.pdf`)
- `--chrome <path>`: Chrome binary for `glide pdf`
- `--export <dir>`: same as `glide build -o <dir>`

The build output is self-contained (`index.html`, `glide.js`, `assets/`). It copies local files that the slides load (`img`, `video`, `audio`, `source`, `track`, `script`, `iframe`, `link`, `embed`, `object`, markdown images) into `assets/`. A copied HTML page (iframe) keeps its own relative links, so those files must be referenced from the markdown too or kept next to it by hand.
It opens from `file://`, but without transitions (browsers treat each local file as cross-origin, so the canvas capture drops images). Serve the folder over http to get transitions.

### PDF export

`glide pdf slide.md` prints every slide as one page with headless Chrome (or Chromium / Edge). It looks for Chrome at `--chrome <path>`, then `CHROME_PATH`, then the usual install paths.

It prints once the deck is [ready](#ready): fonts, images and video frames of every slide, and the deck scripts, including async ones. After 30s it prints anyway, with a warning.

The page size comes from the `printSize` frontmatter (alias `print_size`), in px. Default `1280x720`.

```yaml
---
printSize: 960x540
---
```

To print from the browser, press `⌘P` / `Ctrl+P` in the deck. glide swaps in the print view (every slide as a page), waits for images and fonts, then opens the Print dialog. The deck comes back on the same slide afterwards. File > Print in the menu also works, but images that have not loaded yet may be missing; use the key or `?print` instead.

You can also open the deck with `?print` in the URL (e.g. `http://localhost:3000/?print`). That view stacks all slides as pages.

Limits of print mode:

- Slide `<script>`s do not run, so canvases drawn by scripts are blank.
- Videos show their poster or first frame.
- No transitions.
- A slide taller than the page is scaled down to fit.

### Embed in a page

Add `?embed` to the deck URL and put it in an iframe, e.g. in a blog post:

```html
<iframe src="https://example.com/my-talk/?embed" style="width:100%;aspect-ratio:16/9;border:0"
  loading="lazy" allowfullscreen></iframe>
```

- A bar at the bottom right has prev / next, the page counter, fullscreen and a link that opens the deck in a new tab at the current slide.
- Keys work once the iframe has focus (click it). Click and swipe turn pages as usual.
- The GPU stage starts on the first hover, click or key, so a page with many decks does not run out of WebGL contexts. The first page turn may be a cut.
- Off screen, the deck stops capturing frames.
- `#N` picks the first slide: `?embed#5`.
- `allowfullscreen` is needed for the fullscreen button; without it the button is hidden.
- With the library, pass `run(md, { embed: true })`.

### As a library

```js
import { run } from "@fand/glide";

const md = await fetch("./slide.md").then((r) => r.text());
const glide = run(md, { theme: "mocha", baseUrl: "./", transitions: true });
glide.next();
glide.on("change", ({ to }) => console.log("slide", to));
```

`run()` returns the glide object (type `Glide`). In a page built by the CLI it is also `window.glide`, and slide scripts and deck scripts get it as `glide`. It has `current`, `step`, `currentSlide`, `next()`, `prev()`, `goto(i)`, `on(name, fn)` ([events](#events)), `mount(selector, fn)` ([set-up and clean-up](#set-up-and-clean-up)), `ready`, `waitFor(promise)` ([ready](#ready)) and `destroy()`.

### Ready

`glide.ready` is a promise that resolves once the first screen is complete:

- the `css:` stylesheet and fonts,
- the images (decoded) and videos (first frame) of the slide on screen. In print mode, every slide's. Lazy images and `preload="none"` videos are skipped, except in print mode,
- the [deck scripts](#deck-scripts), including the promises their default exports return,
- the GPU stage. Not in [embed mode](#embed-in-a-page), which starts it on the first input,
- the promises given to `glide.waitFor(promise)`.

A file that fails to load counts as done. Other slides' media is not waited for; glide preloads the images of the next and previous slides as you go.

`glide.waitFor(promise)` holds `glide.ready` for work glide cannot see, e.g. an effect drawn after the deck scripts ran:

```js
export default function (glide) {
  return glide.mount("img.vfx-logo", (img) => {
    glide.waitFor(drawLogo(img));
    return () => clearLogo(img);
  });
}
```

- A rejected promise counts as settled. glide does not log it; your code owns its errors.
- Once `glide.ready` has resolved (or the deck is destroyed), `waitFor` does nothing. So a `glide.mount` function can call it on every mount.
- A call made while glide is finishing still counts. After the last fonts and frames, glide checks again and waits for any new promise.
- No timeout: a promise that never settles holds `glide.ready` forever. `glide pdf` prints after 30s anyway, with a warning.
- It works in print mode. `glide.mount` does nothing there, so a script that draws into the print view calls `waitFor` by hand.
- Slide scripts can call `glide.waitFor(...)` too. It only matters on the first slide, before the deck is ready.

When it resolves, glide sets `data-ready` on `#glide` (`#glide-print` in print mode) and `data-glide-ready="1"` on `<html>`.

```js
const glide = run(md);
await glide.ready;
document.getElementById("loading").remove();
```

If the deck is destroyed first, `glide.ready` rejects with an `AbortError`. The rejection is marked as handled, so a page that never uses `glide.ready` sees no error.

## Markdown

```md
---
title: My talk
theme: mocha
transition: swipe
duration: 0.5
layout: normal
css: ./style.css
header:
  - Kyoto.js
  - [GitHub](https://github.com/fand/glide)
---

# First slide

---
<!-- transition: swipe left -->
<!-- duration: 1 -->
<!-- layout: center -->
<!-- theme: red_white -->

# Second slide

---
<!-- layout: two-column -->

## Title

Left

|||

Right
```

- Slides split on `---` lines (ignored inside code fences).
- Frontmatter keys: `title`, `lang` (HTML `lang`, e.g. `ja`; default `en`), `meta` (description, OG image, URL; see [Meta tags](#meta-tags)), `theme`, `transition`, `duration` (seconds), `stepTransition` and `stepDuration` (see [Steps](#steps)), `layout`, `css` (extra stylesheet, relative to the md), `template` (HTML page the deck goes into, see [HTML template](#html-template)), `script` (scripts run once at deck start, see [Deck scripts](#deck-scripts)), `header` (items shown at the top right), `printSize` (PDF page size, e.g. `960x540`), `seekBar` (`false` turns off the [seek bar](#seek-bar)), `transitions` (custom shaders, see [Custom transitions](#custom-transitions)).
- Per-slide directives at the top of a slide: `<!-- transition: NAME ARGS -->`, `<!-- duration: N -->` (`A | B` for a different back one, see [Going back](#going-back)), `<!-- layout: ... -->`, `<!-- theme: ... -->`, `<!-- live -->`, `<!-- gpu: false -->`, `<!-- hide -->`, `<!-- class: a b -->`. They override the frontmatter.
- `<!-- hide -->` (or `<!-- hide: true -->`): ←/→, swipe, Home/End skip the slide while presenting. It stays in print / PDF and keeps its page number, and `#N` still opens it.
- `<!-- section: NAME -->` names a section. The slide and every slide after it get `data-section="NAME"` on their `<section class="slide">`, until the next `section` directive. `<!-- section -->` with no name clears it. The name shows at the bottom left (`.section-label`), outside the transition. `#glide` also gets `data-section` for the current slide.
- `<!-- class: a b -->` adds classes to the slide's `<section>`, after glide's own `slide layout-* theme-*`. Names are split on spaces. This slide only; later slides do not get them. The print view gets them too. Scripts can read them as `glide.slides[i].classes`.
- Styling outside the slide: the header, section label and counter sit outside the slide, so use `:has()` in your `css`. The rule flips when the new slide is inserted, just before its transition starts. The section label fades in 0.2s by default; set its `transition` to change that.
  ```css
  /* Hide the section label on some slides. */
  #glide:has(.slide.no-label) .section-label { opacity: 0; }
  /* Or by layout; no directive needed. */
  #glide:has(.slide.layout-center) .section-label { opacity: 0; }
  /* Print / PDF: each page has its own label. */
  .print-page:has(.slide.no-label) .section-label { display: none; }
  ```
- `--glide-duration` on `#glide` is the duration of the slide transition, for CSS that moves in step with it:
  - Right before the new slide is inserted, glide sets it to the duration of the transition about to play, e.g. `2.5s`. A cut gives `0s`.
  - At the end of the transition (`change`), it goes back to `0s`.
  - It is always set (`0s` at start), so `var(--glide-duration)` needs no fallback. Steps don't change it. Not set in print.
  - CSS starts when the slide is inserted, 2–3 frames before the GPU animation starts.

  This hides the section label on `center` slides, in step with the transition, instead of the default 0.2s. It fades out over the first half and back in over the second half:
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
- `|||` splits a `two-column` slide into left and right. Headings at the top of the left side span both columns. To keep a heading in the left column, put text before it.
- Markdown links open in a new tab, like Slidev. Links starting with `.`, `/` or `#` (e.g. `[next](#3)`) stay in the tab. To choose yourself, write `<a href="..." target="...">`.
- Raw HTML works, e.g. `<img src="cat.gif" class="center w-60">`. Utility classes: `center`, `w-20` `w-30` `w-40` `w-60` `w-70` `w-80` `w-100`.

### Meta tags

The `meta:` block in the frontmatter adds `<meta name="description">`, Open Graph (`og:*`) and Twitter card (`twitter:*`) tags. `og:title` comes from `title`. `url` also adds `<link rel="canonical">`.

```yaml
---
title: My talk
meta:
  description: GPU transitions for Markdown slides
  image: ./cover.png
  url: https://example.com/my-talk/
---
```

SNS crawlers need an absolute `og:image`, so a relative `image` is resolved against `url`. End `url` with `/` (or `index.html`). `glide build` copies a local `image` into the output, like `css`.

### HTML template

`template:` in the frontmatter names an HTML page (relative to the md) for `glide`, `glide build` and `glide pdf` to put the deck into. Use it for tags glide does not write (favicon, fonts, analytics, `rel="author"`) or for markup and scripts that must run before the deck starts (e.g. a loading screen).

See the [HTML template guide](docs/template.md) for recipes, print / PDF notes and errors, and [`examples/template.md`](examples/template.md) for a runnable example.

```yaml
---
title: My talk
template: ./page.html
---
```

```html
<!doctype html>
<html lang="ja">
  <head>
    <meta name="glide">
    <link rel="icon" href="./favicon.png">
  </head>
  <body>
    <div id="loading">Loading...</div>
    <div id="glide-root"></div>
    <script src="./after-deck.js"></script>
  </body>
</html>
```

- `<meta name="glide">` is replaced by glide's head: charset, viewport, `<title>`, the [meta tags](#meta-tags) and a base style. Tags the template already has before `#glide-root` are left out: `<meta charset>`, viewport, `<title>`, a `<meta>` with the same `name` / `property`, `<link rel="canonical">`.
- The deck mounts into `<div id="glide-root"></div>`, and glide's scripts go right after it. Scripts above it run before the deck exists; scripts below it run once `window.glide` is set.
- Both placeholders are required, once each, outside comments. Otherwise `glide build` / `glide pdf` stop with an error, and `glide` shows it in the page until the file is fixed.
- `<html lang>` in the template wins over `lang:`.
- URLs in the template resolve against the page, i.e. the md's folder, not the template's. Keeping the template next to the md avoids surprises.
- `glide build` copies local files the template loads (`src` / `href` of `img`, `script`, `link`, ...) with the same rules as `css:`, plus the files its scripts import. Other URLs inside inline `<style>` or `<script>` are not followed.
- `glide` reloads when the template changes.
- Template scripts also run in print mode (`?print`, `glide pdf`). Check `document.documentElement.classList.contains("glide-print")` or the `print` URL param to skip.
- `run()` from the library does not read `template:`; you write the page yourself there.

### Layouts

`normal` (default), `center`, `two-column`.

### Themes

- Catppuccin: `mocha` (default), `macchiato`, `frappe`, `latte`
- glide v1 colors: `red_white`, `red_black`, `blue_white`, `blue_black`, `yellow_white`, `yellow_black`, `green_white`, `green_black`, `black_white`, `black_red`

### Navigation

- Next: `→` `l` `Space` `PageDown`, or click the right side. Shows the next [step](#steps) first, if any.
- Prev: `←` `h` `PageUp`, or click the left side. Hides the last shown step first, if any.
- `Home` / `End`
- Scroll a slide taller than the screen: `↓` `j` / `↑` `k`, or the mouse wheel. At the top or bottom of the slide, the wheel scrolls the page around it (e.g. a blog with the deck in an iframe)
- `#N` in the URL opens slide N; `#N.S` opens it with S steps shown
- Touch: swipe left / right to go forward / back; tap the right / left side like a click. A vertical swipe scrolls a tall slide. A touch that moves more than 10 px is not a tap.
- `f`: fullscreen (`Esc` exits)
- `?`: show the keys; any key or click closes it
- Click the page counter to open the [seek bar](#seek-bar)
- `⌘P` / `Ctrl+P`: print all slides, one per page (see [PDF export](#pdf-export)). Works even while a text field has focus.
- Clicks on links, form controls, `canvas`, `video`, `audio`, `iframe`, `summary`, `label`, elements with `tabindex`, and anything inside `[data-glide-interactive]` do not turn the page, by click, tap or swipe. Neither does a drag (text selection, slider).
- Keys go to a focused text field, slider or select, and `Space` / `Enter` to a focused button or link. Press `Esc` to give the keys back to the deck. Inside `[data-glide-interactive]`, the deck ignores all keys.

### Seek bar

Click the page counter (bottom right) to show a slider in the footer. Drag it to jump between slides.

- Dragging cuts between slides, with no transition. A slide opens at step 0.
- It skips `<!-- hide -->` slides.
- `Esc`, a click outside the bar, or another click on the counter closes it. That click does not turn the page.
- Not shown in print mode or in a deck with one slide.
- Turn it off with `seekBar: false` in the frontmatter, or `run(md, { seekBar: false })`.

Style it from your `css:` file. Colors and sizes are custom properties on `.seek-bar`:

| Property | Default | |
|---|---|---|
| `--seek-fill` | `var(--fg)` | The line up to the thumb, and the thumb |
| `--seek-track` | `var(--border)` | The rest of the line |
| `--seek-track-size` | `2px` | Line thickness |
| `--seek-thumb-size` | `0.7rem` | Thumb diameter |
| `--seek-height` | `1.6rem` | Height of the hit area |

```css
.seek-bar { --seek-fill: hotpink; --seek-thumb-size: 1rem; }
```

For more, write rules for `.seek-bar` and its parts (`::-webkit-slider-thumb`, `::-webkit-slider-runnable-track`, `::-moz-range-thumb`, ...). glide's own rules are as weak as a single class, so yours win without `!important`.

- The bar is `<input type="range" class="seek-bar">` in `#overlay`. The counter is `<button class="counter">`.
- `#glide` has `data-seek-open` while the bar is open.
- glide sets these on `#glide`; read them, don't set them: `--seek-right` (px from the overlay's right edge to the counter's left edge; the whole control bar in embed mode), `--seek-center` (px from the overlay's bottom to the counter's middle), and `--seek-progress` (0–1, on the bar).

## Steps

Show parts of a slide one by one. Mark them with `data-step` in raw HTML:

```html
<ul>
  <li data-step>One</li>
  <li data-step>Two</li>
</ul>

<img src="cat.png" data-step="glitch 0.6s">
```

The value is `[N] [NAME ARGS...] [Ds]`, all parts optional: `data-step`, `data-step="3"`, `data-step="glitch"`, `data-step="2 swipe up"`, `data-step="2 tile hex 8 0.4s"`, `data-step="0.5s"`.

- `N` (a positive integer): the step number. Elements with the same number show together. Without it: the previous step element's number + 1 (document order); the first one is 1.
- `NAME ARGS`: the transition, same syntax as `<!-- transition: NAME ARGS -->`. `Ds`: the duration in seconds (`0.6s`, `.5s`, `1s`). With several elements in one step, the first one (document order) that sets each wins.
- Hidden elements use `visibility: hidden`, so the layout does not move.
- Deck defaults in the frontmatter: `stepTransition` (default `crossfade`, also as a [params block](#transition-params) or a `transitionDefs` name) and `stepDuration` (default `0.3`).
- The transition runs only over the boxes of the elements that change. Anything that overlaps those boxes gets the effect too.
- `datamosh`, `jpeg_glitch` and `pixelsort` can't run on part of a slide; they fall back to `crossfade` with a warning.

Markdown inside an HTML block needs a blank line after the opening tag and before the closing tag (CommonMark):

```md
<div data-step>

- **Markdown** works here

</div>
```

Navigation:

- Next shows the next step, then goes to the next slide. Prev hides the last shown step, then goes to the previous slide with all its steps shown.
- `Home` / `End`, `goto(i)` and `#N` open a slide at step 0. `#N.S` opens slide N with S steps shown; the hash follows every step.
- Print (`?print`, `⌘P`, `glide pdf`) shows all steps.

Steps show at once, with no animation, without HTML-in-Canvas, on `gpu: false` and parked slides (see [What the GPU stage can show](#what-the-gpu-stage-can-show)), with `--no-gpu`, and with reduced motion.

From script: `glide.step` is the number of steps shown on the current slide, `glide.steps` its step count. `glide.on("step", fn)` calls `fn({ slide, from, to, direction })` when a step shows or hides, and the `change` event has `step` too (see [Events](#events)).

## Interactive slides

Every slide is plain HTML, so it can hold video, iframes, canvases, forms and its own `<script>`. See [`examples/demo2.md`](examples/demo2.md).

### Scripts

glide runs a slide's `<script>` tags each time the slide mounts (the slide's DOM is rebuilt every time), in document order:

- Inline scripts run on every mount. Classic ones are wrapped in a `{ }` block, so top-level `let` / `const` do not clash with the last mount. `function` declarations inside them are not global; assign to `window` if you need a global.
- External scripts (`<script src>`) load once per page and are skipped on later mounts. Put per-mount code inline.
- A classic script waits for the external scripts above it, so `<script src="p5.js">` then an inline script works. Module scripts (`type="module"`) run when they are ready.

Set up an element and clean up when the slide leaves with `glide.mount(selector, fn)`:

```html
<canvas id="c"></canvas>
<script>
  glide.mount("#c", (canvas, { slide, index }) => {
    const ctx = canvas.getContext("2d");
    let raf = requestAnimationFrame(function loop() { /* draw */ raf = requestAnimationFrame(loop); });
    return () => cancelAnimationFrame(raf);   // stop loops, p5.remove(), loseContext(), ...
  });
</script>
```

- Inline scripts (classic and module) get a `glide` for this mount of this slide. It is the [glide object](#as-a-library) (`glide.next()`, `glide.current`, `glide.on()`, ...) with its own `mount`.
- `fn(el, { slide, index })` runs once for each match in this slide, in document order. `slide` is the `<section>`, `index` its slide number. `.slide` matches the section itself.
- The function `fn` returns runs when the slide unmounts, before its DOM is removed. With a transition, the old slide unmounts after its last frame has been captured.
- One search per mount: elements a script adds later are not matched.
- A script that runs after its slide is gone (a slow module, or code after `await`) gets a `mount` that does nothing.
- Write `glide.mount`, not `window.glide.mount`. `window.glide.mount` is deck-wide: it adds a registration for every slide on every mount.
- Do not declare your own top-level `glide` in a slide script. It clashes with the one glide adds (SyntaxError).
- `<script src>` runs once per page, so a `mount` there is deck-wide, like in a [deck script](#set-up-and-clean-up).

### Deck scripts

`script:` in the frontmatter runs files once for the whole deck, whatever slide you open first. Paths are relative to the md. Give one path or a list:

```yaml
script:
  - ./bg.js
  - ./bg-sync.mjs
```

- They run in order, after the deck is in the DOM, in normal and print mode (`?print`).
- `.js` loads as a classic script. Use `window.glide`.
- `.mjs` loads as a module. If its default export is a function, glide calls it with the glide object. A returned function runs on `glide.destroy()`.
- If the default export returns a promise (an `async` function), the next script and [`glide.ready`](#ready) wait for it. Use it for set-up that must be done before the deck counts as ready, e.g. a WebGL scene, or a drawing that must be in the PDF. The promise's value is the cleanup function.
- For work that starts later (e.g. inside `glide.mount`), use [`glide.waitFor(promise)`](#ready).
- Module scripts do not load on `file://`. Serve the folder over http.
- `glide build` copies them like `css:`, plus the local files they import (`import`, `import()`, `new URL(…, import.meta.url)`). Only files inside the md's folder are copied. See [Files a script imports](docs/template.md#files-a-script-imports) for the rules.

#### Set-up and clean-up

`glide.mount(selector, fn)` sets up the elements matching `selector` each time a slide mounts, and cleans them up when it unmounts:

```js
// logo.mjs
export default function (glide) {
  return glide.mount("img.logo", (img) => {
    const spin = img.animate([{ rotate: "0turn" }, { rotate: "1turn" }], { duration: 4000, iterations: Infinity });
    return () => spin.cancel();
  });
}
```

- It also applies to the slide on screen when it is made, so the first slide needs no call by hand.
- `fn(el, { slide, index })` runs once for each match in the mounted slide, never in glide's copies used for transitions. `.slide` matches the section itself, for work on the whole slide.
- The function `fn` returns runs when the slide unmounts. If `fn` returns a promise (an `async` function), its value is the cleanup; if the slide is gone by then, the cleanup runs at once. `glide.ready` does not wait for that promise; use [`glide.waitFor`](#ready).
- `fn` runs right after the slide is in the DOM, before its slide scripts start, so it does not find elements a slide script creates.
- An `fn` or cleanup that throws is logged and does not stop the others.
- `mount` returns a function that removes the registration and runs the cleanups of the elements mounted now. Returning it from the deck script runs it on `glide.destroy()`.
- Not called in print views (`?print`, `glide pdf`, `⌘P`). A deck script that draws into the print view does it by hand.

A registration lives as long as the script that made it:

| Called from | Runs | Applies to | Ends |
|---|---|---|---|
| Deck script (`script:`), template script, library code | once | every slide | `glide.destroy()`, or the returned function |
| Inline `<script>` in a slide | on every mount | that mount of that slide | when the slide unmounts |
| `<script src>` in a slide | once per page | every slide (same as a deck script) | `glide.destroy()` |

#### Events

`glide.on(name, fn)` calls `fn(detail)` on a deck event and returns a function that removes the listener. `glide.destroy()` removes them all. A listener that throws is logged and does not stop the others.

| name | when | detail |
|---|---|---|
| `transition` | The animation of a slide change starts. Not on a cut. | `{ from, to, direction, name, duration, ease, reverse }` |
| `change` | The new slide is the only one shown: when the transition ends, or right away on a cut. | `{ from, to, direction, step }` |
| `step` | A step shows or hides. | `{ slide, from, to, direction }` |

- With a transition: the new slide mounts (deck-wide `mount` functions run, then its scripts start), then `transition`, then `change` when the animation ends. On a cut (`none`, `duration: 0`, `gpu: false`, `--no-gpu`, reduced motion, a shader that fails to load): `change` only.
- `change` fires at the end of the transition, not on the key press. To move with the transition, use `transition`. To set up the new slide's DOM early, use [`glide.mount`](#set-up-and-clean-up).
- CSS that only needs the duration can use `--glide-duration` (see [Markdown](#markdown)), with no script.
- Fast keys: a new `transition` or a `change` ends the last transition. A → B → C fast gives `transition` (B), `transition` (C), then one `change` (C) with `from` = A.
- Every burst of key presses ends in one `change`. A → B → A fast gives a `change` with `from === to`.
- A shader that fails to compile gives `transition`, then `change` at once.
- `glide.current` and the hash change before either event. `change.step` is `glide.step` when it fires.
- The first slide fires nothing: use [`glide.ready`](#ready). Nothing fires in print mode.
- `duration` is in seconds. `ease` is `"smoothstep"`, `"linear"` or a function from 0..1 progress to `t`. `reverse` is true when the transition plays backwards. `name` is the transition's name after aliases and `transitionDefs`, e.g. `swipe`.

`glide.currentSlide` is the `<section>` on screen. Inside `transition` and `change` it is the new slide.

This script moves a shared background (`#bg`, outside the slides) in step with the transitions:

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

### What the GPU stage can show

Transitions work on a capture of the slide. glide re-captures every frame while the slide has `video`, `canvas`, `iframe`, a GIF, SMIL, a running CSS animation, or right after user input. Each capture costs one full-screen texture upload per frame. Set `<!-- live: false -->` to stop that, or `<!-- live -->` to force it.

Some content cannot be shown live in the GPU stage. glide then **parks** the slide: it takes part in transitions like any other slide, and while idle it is moved out of the stage into a plain-DOM layer above it, where it plays and takes input normally. Before the next transition it moves back, one capture lands, and the transition starts from it; a still copy of the slide covers the screen for those few frames. The move keeps the element itself (`moveBefore()`), so iframes do not reload, and video, typed text and scroll positions carry over. Parked slides are not re-captured while idle.

- cross-origin iframes (YouTube, ...): captured blank, so they show black during the transition;
- without HTML-in-Canvas (the fallback): also video, canvases, iframes, GIFs, SMIL, scripts and interactive content, since dom-to-canvas cannot draw them or loses their state (typed text, scroll position). Their transitions use the dom-to-canvas capture, so those parts may look blank mid-transition;
- if the browser does not send clicks into HTML-in-Canvas (older Chrome builds): slides with form controls, iframes, audio, `<canvas>`, `<script>`, `[onclick]` or `[data-glide-interactive]`. Canvases and scripts are included because glide can't tell which ones listen for the pointer.

Canvases (2D, WebGL, p5.js, three.js) stay in the GPU stage. Chrome draws a nested canvas at the wrong size or clips it; vfx-js detects that and redraws each canvas over the capture at its layout size. Elements stacked above a canvas are hidden by that redraw.

Override per slide: `<!-- gpu: false -->` keeps the slide in the plain-DOM layer the whole time (transitions into and out of it are cuts); `<!-- gpu: true -->` keeps it in the GPU stage even while idle.

## Transitions

Transitions run in WebGL on [VFX-JS](https://github.com/fand/vfx-js) with HTML-in-Canvas.
HTML-in-Canvas needs Chrome 157+.
Other browsers use a slower fallback (dom-to-canvas), where animated GIFs and videos do not move.

Set them per deck (frontmatter) or per slide (directive). A slide's transition plays when you move to it; moving back plays it in reverse.

| Name | Aliases | Description |
| --- | --- | --- |
| `crossfade` | | Fades the old slide into the new one. |
| `fade` | | Fades the old slide out fully, then fades the new one in. |
| `swipe` (default) | `slide` | Slides the new slide in. Arg `left` (default), `right`, `up`, `down` is the way the content moves: `swipe left` moves the old slide out to the left and brings the new one in from the right. |
| `zoom` | | The old slide shrinks into the center while the new one grows out of it. |
| `zoom_blur` | `zoom-blur` | Crossfade with a radial blur and RGB split that peaks halfway. |
| `zoom_in` | `zoom-in` | Both slides zoom in while they crossfade: the old one grows to `zoom`x, the new one grows from 1/`zoom` to 1x. A radial blur with RGB split peaks halfway. Args: zoom center as `x y` in 0–1 from the top left (default `0.5 0.5`), or words `left`, `right`, `top`, `bottom`, `center` (`zoom_in top-left`). Arg `mirror` fills the space around the small new slide with its mirror image instead of the background. Params `x`, `y`, `zoom` (default `3`), `mirror` (default `false`). |
| `crosszoom` | `cross-zoom` | Crossfade through a zoom blur toward the center that peaks halfway. |
| `glitch_slide` | `glitch-slide` | Rows slide sideways with RGB split; the slide swaps halfway. |
| `glitch` | | Jittery RGB-split offsets; the slide swaps halfway. |
| `datamosh` | | Hard cut through a datamosh: the old slide's blocks smear into the new one, hold for 25% of `duration`, then heal block by block. Arg: block size in px (default `32`). |
| `pixelsort` | | The old slide melts into sorted pixel streaks, and the new one sorts back out. Arg `up` (default), `down`, `left`, `right`: the sort direction. |
| `distort_fade` | `distort-fade` | Crossfade while noise warps the content, peaking halfway. |
| `jpeg_glitch` | `jpeg-glitch` | Hard cut through a real JPEG glitch (encode, corrupt bytes, decode) that peaks halfway. Params `iterations` (default `4`), `quality` (0–1, default `0.1`). |
| `lens_distortion` | `lens-distortion`, `lens` | A lens warp grows from the center, swaps the slide at the peak and relaxes. Params `strength` (default `1`), `dispersion` (default `0.6`), `zoom` (default `3`). |
| `pixel_scan` | `pixel-scan` | A front of glowing pixel cells takes the old slide away; a second front brings the new one in. Arg `right` (default), `left`, `up`, `down`, `center`. Param `blackout` (default `true`). |
| `pixel_stretch` | `pixel-stretch` | The old slide stretches into vertical streaks from the top down, then the new one settles from the top down. |
| `slit_scan` | `slit-scan` | A scan line smears the old slide into stripes with RGB lag; a second sweep draws the new one out. |
| `tile` | | The old slide splits into tiles that shrink away. Args in any order: direction `center` (default), `left`, `right`, `up`, `down`; shape `hex` (default) or `square`; tile count (default `12`). Param `shadow` (default `0.5`). |
| `none` | | No animation. |

Unknown names fall back to `crossfade`. `duration` is in seconds (default `0.5`).

### Transition params

Write the transition as a block to pass params by name. `type` is the transition; `duration` and `ease` (`smoothstep` or `linear`) set the timing; every other key goes to the [VFX-JS transition](https://github.com/fand/vfx-js/blob/main/docs/TRANSITION.md) as a constructor param (`direction`, `blockSize`, `amount`, ...).

```yaml
---
transition:
  type: pixelsort
  direction: right
  duration: 1.5
---
```

Params by name win over words (`pixelsort up` with `direction: right` sorts right).

Give a block a name under `transitionDefs:` to reuse it on slides:

```yaml
---
transitionDefs:
  melt:
    type: pixelsort
    direction: right
    duration: 1.5
---
<!-- transition: melt -->
```

A slide's `<!-- duration -->` beats the transition's `duration`, which beats the deck's.

### Going back

By default, going back plays the transition in reverse. Write `forward | back` to use another one when going back:

```md
<!-- transition: zoom_in | fade -->
<!-- duration: 3 | 1 -->
```

Going from the slide before to this one zooms in for 3s. Going back from this slide fades for 1s.

- On a slide, the back side is used when leaving that slide backward (it pairs with the forward side, which is used when entering it).
- Works in the frontmatter too (`transition: swipe | fade`, `duration: 0.5 | 0.2`). A slide's sides override the deck's one by one: `<!-- transition: | fade -->` keeps the deck's forward transition.
- An empty back side (`<!-- transition: zoom_in | -->`) plays `zoom_in` in reverse, even if the deck sets a back transition.
- Back duration: the slide's, then the back transition's own `duration`, then the deck's. A slide's forward `duration` doesn't apply to its back transition.

Moving content is re-captured every frame automatically; see [What the GPU stage can show](#what-the-gpu-stage-can-show).

### Custom transitions

Ship your own shaders next to the markdown and name them under `transitionDefs:` with a path:

```yaml
---
transitionDefs:
  wipe: ./wipe.frag
  burn: ./shaders/burn.glsl
---
```

Then use them like built-ins: `<!-- transition: wipe -->`. A custom name hides a built-in of the same name. Custom transitions take no args (glide warns if you pass some).

A shader file is a GLSL ES 3.0 body that defines `vec4 transition(vec2 uv, float t)`:

- `uv` is 0..1 over the slide, origin at the bottom left.
- `t` goes 0 → 1, already eased. Moving back plays it in reverse for you (old and new swap roles), so write only the forward animation.
- Read the slides with `readFrom(uv)` (old) and `readTo(uv)` (new). Reads are premultiplied alpha. Reads outside 0..1 return transparent black; `inRange(uv)` tells you if a point is inside.
- Uniforms you can use: `t`, `reverse`, `resolution` (px), `time` (s). Do not declare your own uniforms; nothing sets them.
- Do not write `#version` or `precision`; glide adds them and refuses a shader that has `#version`.
- Return the output color, premultiplied. Transparent areas show the page behind the deck.

`examples/wipe.frag`:

```glsl
// Diagonal wipe with a soft edge, from the bottom-left corner.
const float EDGE = 0.1;

vec4 transition(vec2 uv, float t) {
  // 0 at the bottom-left corner, 1 at the top-right.
  float d = (uv.x + uv.y) * 0.5;
  // Move the edge from just before 0 to just past 1, so both ends are clean.
  float p = t * (1.0 + 2.0 * EDGE) - EDGE;
  float m = smoothstep(p - EDGE, p + EDGE, d);
  return mix(readTo(uv), readFrom(uv), m);
}
```

The CLI reads the files (they must be inside the markdown's folder) and puts them in the page, so `glide build` output needs no extra files. Edits reload in `glide slide.md`. With the library, pass the sources yourself: `run(md, { shaders: { wipe: src } })`, or call `registerTransition({ name, load, parseArgs })` to add one for every deck. `load` returns a [VFX-JS transition class](https://github.com/fand/vfx-js/blob/main/docs/TRANSITION.md), e.g. a `ShaderTransition` subclass or a preset from `@vfx-js/transitions`.

If a shader fails to compile, glide logs the error to the console and cuts straight to the next slide.

## Development

```
$ pnpm install
$ pnpm start [file.md]  # build, then serve with the CLI (default: examples/demo.md)
$ pnpm dev            # Vite dev server on src/runtime (no CLI)
$ pnpm build
$ pnpm test
```

## Changelog

See [CHANGELOG.md](CHANGELOG.md). Release steps: [RELEASING.md](RELEASING.md).

## LICENSE

MIT
