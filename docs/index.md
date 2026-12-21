---
title: glide docs
lang: en
theme: latte
transition: crossfade
duration: 0.2
template: ./page.html
header:
  - [GitHub](https://github.com/fand/glide)
meta:
  description: Docs for glide, a Markdown slideshow with GPU transitions.
  url: https://amagi.dev/glide/
transitionDefs:
  melt:
    type: pixelsort
    direction: right
    duration: 1.5
  wipe: ./wipe.frag
---

<!-- section: Intro -->
<!-- layout: two-column -->

```md
# glide

Markdown slideshow with
**GPU transitions**.

- Write slides in Markdown
- Pick a transition per slide
- Build a static site or a PDF

Press `→` to go on.
```

|||

# glide

Markdown slideshow with
**GPU transitions**.

- Write slides in Markdown
- Pick a transition per slide
- Build a static site or a PDF

Press `→` to go on.

---

## Quick start

```sh
npm i -g @fand/glide
glide slide.md                 # dev server with live reload
glide build -o out slide.md    # static site in ./out
glide pdf slide.md             # ./slide.pdf (needs Chrome)
```

`slide.md`:

```md
# First slide

---

# Second slide
```

- The CLI needs Node.js 20+.
- GPU transitions need Chrome 157+ (HTML-in-Canvas). Other browsers use a slower fallback.

---

## CLI

| Option | Meaning |
| --- | --- |
| `-p, --port <n>` | Dev server port (default `3000`) |
| `--host` | Listen on all interfaces |
| `--no-open` | Do not open the browser |
| `--no-gpu` | Turn off transitions |
| `-t, --theme <name>` | Theme (beats the frontmatter) |
| `-o, --out <path>` | Output dir, or the PDF file |
| `--chrome <path>` | Chrome binary for `glide pdf` |

- **Build**: `glide build` copies the local files your slides load into the output. Serve it over http; on `file://` there are no transitions.
- **PDF**: one slide per page. Set the size with `printSize: 960x540` (default `1280x720`).
- **Print**: press `⌘P` / `Ctrl+P`, or open [`?print`](./?print). Slide scripts do not run, and all steps show.
- **Embed**: see the [next slide](#4).

See also: [CLI guide](https://github.com/fand/glide/blob/main/docs/cli.md).

---

## Embed

Add `?embed` to the deck URL and put it in an iframe:

```html
<iframe src="https://amagi.dev/glide/?embed" style="width:100%;aspect-ratio:16/9;border:0"
  loading="lazy" allowfullscreen></iframe>
```

This deck, embedded:

<iframe class="docs-embed" title="glide docs, embedded" allowfullscreen></iframe>
<script>
  // Set here, not in the markup: glide build would look for a file to copy.
  glide.mount("iframe.docs-embed", (iframe) => {
    iframe.src = "./?embed";
  });
</script>

- The bar at the bottom right has prev / next, fullscreen and a link to the full deck.
- Click the deck first to use the keys. `#N` picks the first slide: `?embed#5`.

See also: [Embed in a page](https://github.com/fand/glide/blob/main/docs/cli.md#embed-in-a-page).

---
<!-- section: Markdown -->

## Writing slides

Split slides with `---`. Set deck options in the frontmatter, and slide options in comments at the top of a slide.

```md
---
title: My talk
theme: mocha
transition: swipe
---

# First slide

---
<!-- transition: zoom -->
<!-- layout: center -->

# Second slide
```

- Raw HTML works. Classes for it: `center`, and `w-20` to `w-100` for the width.
- Links open in a new tab. Links that start with `.`, `/` or `#` stay in the tab.

---

## Frontmatter

Options for the whole deck, at the top of the file.

| Key | Meaning |
| --- | --- |
| `title`, `lang` | Page title, HTML `lang` |
| `theme`, `layout` | Deck defaults |
| `transition`, `duration` | Deck transition, seconds |
| `stepTransition`, `stepDuration` | Defaults for [steps](#10) |
| `css`, `script` | Extra stylesheet, [deck scripts](#14) |
| `template` | [HTML template](#15) |
| `meta` | `description`, `image`, `url` for OG tags |
| `header`, `printSize` | Top-right items, PDF page size |
| `transitionDefs` | [Named transitions](#11), [shaders](#13) |

---

## Slide options

Comments at the top of a slide, e.g. `<!-- hide -->`. They beat the frontmatter.

| Name | Meaning |
| --- | --- |
| `transition`, `duration` | Transition into this slide |
| `layout`, `theme` | For this slide |
| `hide` | Skip while presenting. Still printed |
| `section: NAME` | Section name, from this slide on |
| `class: a b` | Classes on this slide's `<section>` |
| `live` | Re-capture every frame, or `live: false` |
| `gpu: false` | Keep the slide out of the [GPU stage](#14) |

---
<!-- theme: mocha -->

## Layouts and themes

**Layouts**: `normal` (default), `center`, `two-column`. In `two-column`, `|||` splits left and right. The [first slide](#1) uses it.

```md
<!-- layout: two-column -->

## Title

Left

|||

Right
```

Headings at the top of the left side span both columns.

**Themes**: this slide uses `mocha`, the default. The rest of this deck uses `latte`.

- Catppuccin: `mocha`, `macchiato`, `frappe`, `latte`
- Two colors: `red_white`, `red_black`, `blue_white`, `blue_black`, `yellow_white`, `yellow_black`, `green_white`, `green_black`, `black_white`, `black_red`

---

## Navigation

| Action | Input |
| --- | --- |
| Next | `→` `l` `Space` `PageDown`, click or tap the right side, swipe |
| Prev | `←` `h` `PageUp`, click or tap the left side, swipe |
| First / last | `Home` / `End` |
| Scroll a tall slide | `↓` `j` / `↑` `k`, or the wheel |
| Fullscreen | `f` |
| Show the keys | `?` |
| Print | `⌘P` / `Ctrl+P` |

- `#N` in the URL opens slide N. `#N.S` opens it with S steps shown.
- Clicks on links, forms, `canvas`, `video` and `iframe` do not turn the page. Nor does anything inside `[data-glide-interactive]`.
- A focused text field takes the keys. Press `Esc` to give them back.
- Click the page counter to show a seek bar.

---

## Steps

Add `data-step` to HTML elements. `→` shows them one by one, then goes to the next slide.

```html
<ul>
  <li data-step>One</li>
  <li data-step>Two</li>
  <li data-step="glitch 1s">Three</li>
</ul>
```

Press `→` to try it:

<ul>
  <li data-step>One</li>
  <li data-step>Two</li>
  <li data-step="glitch 1s">Three</li>
</ul>

- The value is `[N] [transition] [Ds]`, all optional: `data-step="2 swipe up 0.4s"`. Elements with the same `N` show together.
- For Markdown inside a step, leave a blank line after the opening tag and before the closing tag.
- `datamosh`, `jpeg_glitch` and `pixelsort` fall back to `crossfade`.

---
<!-- section: Transitions -->
<!-- transition: zoom_in | fade -->
<!-- duration: 1.5 | 0.5 -->

## Transitions

Set one for the deck in the frontmatter, or for a slide in a comment. Going back plays it in reverse. Write `forward | back` to use another one. This slide uses:

```md
<!-- transition: zoom_in | fade -->
<!-- duration: 1.5 | 0.5 -->
```

Write a block to pass params by name. Name it under `transitionDefs:` to reuse it:

```md
---
transitionDefs:
  melt:
    type: pixelsort
    direction: right
    duration: 1.5
    ease: linear    # or smoothstep
---
<!-- transition: melt -->
```

`type` is the transition. Other keys go to the [VFX-JS transition](https://github.com/fand/vfx-js/blob/main/docs/TRANSITION.md).

---
<!-- transition: melt -->

## Built-in transitions

This slide came in with `melt`, the `pixelsort` above.

| Name | Args |
| --- | --- |
| `crossfade`, `fade`, `none` | |
| `swipe` (default) | `left` (default), `right`, `up`, `down` |
| `zoom`, `zoom_blur`, `crosszoom` | |
| `zoom_in` | Center: `x y` in 0–1, or `top-left`, ... Add `mirror` to fill the edges |
| `glitch`, `glitch_slide`, `distort_fade` | |
| `datamosh` | Block size in px (default `32`) |
| `pixelsort` | `up` (default), `down`, `left`, `right` |
| `jpeg_glitch` | Params `iterations`, `quality` |
| `lens_distortion` | Params `strength`, `dispersion`, `zoom` |
| `pixel_scan` | `right` (default), `left`, `up`, `down`, `center` |
| `pixel_stretch`, `slit_scan` | |
| `tile` | Direction, `hex` or `square`, tile count: `tile left square 8` |

Unknown names fall back to `crossfade`. See also: [Transitions guide](https://github.com/fand/glide/blob/main/docs/transitions.md).

---
<!-- transition: wipe -->

## Custom shaders

This slide came in with `wipe`. Name a shader file under `transitionDefs:` and use it like a built-in:

```yaml
transitionDefs:
  wipe: ./wipe.frag
```

The file defines `vec4 transition(vec2 uv, float t)` in GLSL ES 3.0:

```glsl
vec4 transition(vec2 uv, float t) {
  float d = (uv.x + uv.y) * 0.5;
  float m = smoothstep(t * 1.2 - 0.2, t * 1.2, d);
  return mix(readTo(uv), readFrom(uv), m);
}
```

- `uv` is 0..1 from the bottom left. `t` goes from 0 to 1.
- `readFrom(uv)` is the old slide, `readTo(uv)` the new one. Colors are premultiplied.
- Uniforms: `t`, `reverse`, `resolution`, `time`. Do not add `#version` or `precision`.
- The file must be inside the markdown's folder.

---
<!-- section: Advanced -->

## Scripts

A slide can hold a `<script>`. It runs each time the slide shows.

```html
<canvas width="320" height="320"></canvas>
<script>
  glide.mount("canvas", (canvas) => {
    const ctx = canvas.getContext("2d");
    const loop = (now) => {
      const a = now / 500;
      ctx.clearRect(0, 0, 320, 320);
      ctx.fillStyle = "#8839ef";
      ctx.fillRect(140 + Math.cos(a) * 100, 140 + Math.sin(a) * 100, 40, 40);
      raf = requestAnimationFrame(loop);
    };
    let raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
</script>
```

<canvas width="320" height="320" class="docs-demo"></canvas>
<script>
  glide.mount("canvas.docs-demo", (canvas) => {
    const ctx = canvas.getContext("2d");
    const loop = (now) => {
      const a = now / 500;
      ctx.clearRect(0, 0, 320, 320);
      ctx.fillStyle = "#8839ef";
      ctx.fillRect(140 + Math.cos(a) * 100, 140 + Math.sin(a) * 100, 40, 40);
      raf = requestAnimationFrame(loop);
    };
    let raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
</script>

- `glide.mount(selector, fn)` calls `fn` for each match in this slide. The function it returns runs when the slide leaves.
- `glide.mount` in a deck script does the same on every slide.
- `script:` in the frontmatter runs files once for the deck.
- Video, canvas and GIFs stay live in transitions. Cross-origin iframes do not.

See also: [Scripts guide](https://github.com/fand/glide/blob/main/docs/scripts.md), [What the GPU stage can show](https://github.com/fand/glide/blob/main/docs/transitions.md#what-the-gpu-stage-can-show).

---

## HTML template

`template:` puts the deck into your own HTML page. Use it for a favicon, web fonts, analytics or a loading screen.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta name="glide">
    <link rel="icon" href="./favicon.png">
  </head>
  <body>
    <!-- Runs before the deck exists. -->
    <div id="glide-root"></div>
    <!-- Runs after it: window.glide is the glide object. -->
  </body>
</html>
```

- `<meta name="glide">` becomes the title, meta tags and base style. The deck mounts into `#glide-root`. Both are required, once each.
- URLs resolve against the markdown's folder. `glide build` copies the local files the page loads.
- The template is on the page in print and PDF too. Hide overlays with `html.glide-print` and `@media print`.

See also: [HTML template guide](https://github.com/fand/glide/blob/main/docs/template.md).

---
<!-- layout: center -->

## Links

[GitHub](https://github.com/fand/glide) · [Guides](https://github.com/fand/glide/tree/main/docs) · [Examples](https://github.com/fand/glide/tree/main/examples) · [Changelog](https://github.com/fand/glide/blob/main/CHANGELOG.md)

MIT License

---
<!-- section: API -->

## Script API

Scripts talk to the deck through the glide object (type `Glide`). Where to get it:

| Where | How |
| --- | --- |
| Slide `<script>` | `glide`, for this mount of this slide |
| Deck script `.mjs` | The default export's argument |
| Deck script `.js`, template | `window.glide` |
| Library | `run()` returns it |

```js
// deck.mjs, under `script:` in the frontmatter
/** @param {import("@fand/glide").Glide} glide */
export default function (glide) {
  return glide.on("change", ({ to }) => console.log("slide", to));
}
```

The rest of this section is made from the TSDoc in the source. Types come from `@fand/glide`.

<!-- BEGIN API REFERENCE: made by `pnpm docs:api` from src/runtime. Do not edit by hand. -->

---
<!-- class: api -->

## run()

```ts
function run(md: string, opts: RunOpts = {}): Glide
```

Parse `md` and show it as a deck in `opts.root`.

| Param | Description |
| --- | --- |
| `md` | Markdown source, with frontmatter. |
| `opts` | Options. They beat the frontmatter. |

```js
import { run } from "@fand/glide";

const md = await (await fetch("./slide.md")).text();
const glide = run(md, { theme: "mocha", baseUrl: "./" });
await glide.ready;
glide.on("change", ({ from, to }) => console.log(from, "->", to));
```

### RunOpts

Options for `run()`.

| Name | Type | Description |
| --- | --- | --- |
| `root?` | `HTMLElement` | Element to mount into. Default: `document.body`. |
| `theme?` | `string` | Theme name. Beats the frontmatter `theme`. |
| `baseUrl?` | `string` | Base URL for relative image/video/css paths in the markdown. Default: the page URL. |
| `hash?` | `boolean` | Sync the slide number with `location.hash`. Default: true. |
| `transitions?` | `boolean` | Run WebGL transitions. Default: true. |
| `shaders?` | `Record<string, string>` | Custom transitions for this deck: name -&gt; GLSL body defining `vec4 transition(vec2 uv, float t)`. They shadow built-ins of the same name. |
| `print?` | `boolean` | Print mode: stack every slide as a page for printing / PDF export. No transitions, input handlers or slide scripts. Default: true if the URL has `?print`. |
| `embed?` | `boolean` | Embed mode, for an iframe in another page: a control bar (prev / next, fullscreen, open in a new tab), and the GPU stage starts on the first hover or input. Default: true if the URL has `?embed`. |
| `seekBar?` | `boolean` | Seek bar: click the page counter to show a slider that jumps between slides. Default: the `seekBar` frontmatter key, else true. |

---
<!-- class: api -->

## Glide

The deck object. `run()` returns it. In a page built by the CLI it is
`window.glide`, and slide scripts get their own `glide`.

| Name | Type | Description |
| --- | --- | --- |
| `meta` | [`Frontmatter`](#25) | The frontmatter. |
| `slides` | [`Slide[]`](#24) | Every slide, hidden ones too. |
| `stepDefaults` | [`StepDefaults`](#23) | Defaults for `data-step` elements. |
| `ready` | `Promise<void>` | Resolves once the first screen is complete: the deck css, fonts, the media of the first slide (every slide in print mode), the deck scripts (including the promises their default exports return) and the GPU stage. Then `#glide[data-ready]` and `<html data-glide-ready="1">` are set. Rejects with an AbortError if the deck is destroyed first. |
| `current` | `number` | Index of the current slide, from 0. |
| `currentSlide` | `HTMLElement \| null` | The mounted `<section>` of the current slide, never a clone. Inside `transition` and `change` it is the new slide. Right after `current` changes it can still be the old one, until the swap mounts the new slide. Null in print mode. |
| `step` | `number` | Steps shown on the current slide (0 = only non-step content). |
| `steps` | `number` | Step count of the current slide. |
| `length` | `number` | Slide count. |
| `el` | `HTMLElement` | The deck element, `#glide`. |
| `stage` | `HTMLElement` | The element that holds the mounted slide. |
| `print` | `boolean` | True in print mode (`?print`): every slide is shown, navigation does nothing. |
| `embed` | `boolean` | True in embed mode (`?embed`). |
| `domLayer` | `HTMLElement` | The layer that holds plain-DOM slides. |

### Methods

#### glide.on()

```ts
on<K extends keyof GlideEvents>(name: K, fn: (detail: GlideEvents[K]) => void): () => void
```

Listen for a deck event. Returns a function that removes the listener.
The first slide fires nothing (use `ready`). In print mode nothing fires.

```js
const off = glide.on("transition", ({ to, duration }) => {
  console.log(`to slide ${to} in ${duration}s`);
});
off(); // stop listening
```

#### glide.mount()

```ts
mount<E extends Element = HTMLElement>(
  selector: string,
  fn: (el: E, ctx: MountContext) => void | (() => void) | Promise<void | (() => void)>,
): () => void
```

Call `fn` for each element matching `selector` in a slide (the
`<section>` itself included) each time the slide mounts, and on the slide
mounted now. The function `fn` returns runs when that slide unmounts.
Returns a function that removes the registration and runs the cleanups of
the elements mounted now. In a slide's inline script, `glide.mount` is
for that mount of that slide only. Does nothing in print mode.

```js
glide.mount("video.autoplay", (video) => {
  video.play();
  return () => video.pause();
});
```

#### glide.waitFor()

```ts
waitFor(promise: Promise<unknown>): void
```

Hold `ready` until `promise` settles, for work glide cannot see (an effect
drawn after the deck scripts ran). A rejection counts as settled. Does
nothing once the deck is ready or destroyed.

```js
glide.mount("canvas.scene", (canvas) => {
  glide.waitFor(drawScene(canvas));
});
```

#### glide.next()

```ts
next(): void
```

Show the next step, or go to the next slide. Skips hidden slides.

#### glide.prev()

```ts
prev(): void
```

Hide the last step, or go to the previous slide with all its steps. Skips hidden slides.

#### glide.goto()

```ts
goto(index: number): void
```

Go to slide `index` (from 0, clamped to the deck), with no steps shown.

#### glide.destroy()

```ts
destroy(): void
```

Remove the deck from the page, with its listeners, mounts and deck scripts' cleanups.

#### glide.setSwapHandler()

```ts
setSwapHandler(fn: SwapHandler | null): void
```

Replace how slides swap (the transition layer uses it). `null` restores the default.

#### glide.setStepHandler()

```ts
setStepHandler(fn: StepHandler | null): void
```

Replace how steps show and hide. `null` restores the default.

#### glide.setPlainDom()

```ts
setPlainDom(fn: ((index: number) => boolean) | null): void
```

Choose which slides mount outside the GPU stage, as plain DOM above it
(used by the transition layer for content it cannot capture).

### Types

#### MountContext

What `glide.mount()` passes to its function with each element.

| Name | Type | Description |
| --- | --- | --- |
| `slide` | `HTMLElement` | The `<section>` the element is in. |
| `index` | `number` | Its slide number, for `glide.slides[index]`. |

#### GlideScript

```ts
type GlideScript = (glide: Glide) => void | (() => void) | Promise<void | (() => void)>
```

A deck script module's default export. The returned function runs on
`glide.destroy()`. If it returns a promise, the next script and `glide.ready`
wait for it.

---
<!-- class: api -->
<!-- nav: sub -->

## Events

### GlideEvents

Event names for `glide.on()`, with the detail each one passes.

| Name | Type | Description |
| --- | --- | --- |
| `transition` | [`TransitionDetail`](#20) | The animation of a slide change starts. Not on a cut. |
| `change` | [`ChangeDetail`](#20) | The new slide is the only one shown: when the transition ends, or right away on a cut. |
| `step` | [`StepDetail`](#20) | A step shows or hides. |

### TransitionDetail

Detail of the `transition` event.

| Name | Type | Description |
| --- | --- | --- |
| `from` | `number` | Slide index the deck leaves. |
| `to` | `number` | Slide index the deck goes to. |
| `direction` | [`Direction`](#20) | 1 = forward, -1 = back. |
| `name` | `string` | Registered name after aliases and `transitionDefs`, e.g. `swipe`. |
| `duration` | `number` | Seconds. |
| `ease` | `TransitionEase` | `"smoothstep"`, `"linear"`, or a function from 0..1 progress to `t` (set by a custom class). |
| `reverse` | `boolean` | True when the transition plays backwards (back with no `back` transition). |

### ChangeDetail

Detail of the `change` event.

| Name | Type | Description |
| --- | --- | --- |
| `from` | `number` | Slide index of the last `change` (the start slide before the first one). |
| `to` | `number` | Slide index now shown. |
| `direction` | [`Direction`](#20) | 1 = forward, -1 = back. |
| `step` | `number` | `glide.step` when `change` fires. A slide starts with all steps after `prev()`, else 0 (or the hash's `.S`); steps taken during the transition count. |

### StepDetail

Detail of the `step` event.

| Name | Type | Description |
| --- | --- | --- |
| `slide` | `number` | Slide index. |
| `from` | `number` | Steps shown before. |
| `to` | `number` | Steps shown now. |
| `direction` | [`Direction`](#20) | 1 = forward, -1 = back. |

### Direction

```ts
type Direction = 1 | -1
```

1 = forward, -1 = back.

---
<!-- class: api -->
<!-- nav: sub -->

## Handlers

### SwapHandler

```ts
type SwapHandler = (ctx: SwapContext) => void | Promise<void>
```

Replaces the old slide with the new one. The default calls `mount()` right away.
A transition can snapshot `ctx.current` first, then call `mount()` and animate.
Resolve the returned promise when the animation ends: the overlay (header,
page counter) switches to the new slide's theme then.

### SwapContext

What a `SwapHandler` gets for each slide change.

| Name | Type | Description |
| --- | --- | --- |
| `from` | `number` | Slide index the deck leaves. |
| `to` | `number` | Slide index the deck goes to. |
| `direction` | [`Direction`](#20) | 1 = forward, -1 = back. |
| `stage` | `HTMLElement` | The element that holds the mounted slide. |
| `current` | `HTMLElement \| null` | The section showing now (slide `from`). |
| `mount` | `(duration?: number) => HTMLElement` | Replace the stage content with slide `to` and return its section. Does nothing (returns the mounted section) if another navigation already moved past `to`. `duration` (seconds) goes to `--glide-duration` on `#glide` right before the insert, so CSS that reacts to the new slide can match the transition. Pass the duration that will really play; 0 for a cut. |
| `cut?` | `boolean` | Skip the transition (seek bar drag). |

### StepHandler

```ts
type StepHandler = (ctx: StepContext) => void | Promise<void>
```

Shows or hides the elements of a step change. The default calls `apply()`
right away. `glide.step` has already changed when this runs.

### StepContext

What a `StepHandler` gets for each step change.

| Name | Type | Description |
| --- | --- | --- |
| `slide` | `number` | Slide index. |
| `from` | `number` | Steps shown before. |
| `to` | `number` | Steps shown now. |
| `direction` | [`Direction`](#20) | 1 = forward, -1 = back. |
| `els` | `HTMLElement[]` | `data-step` elements that show (forward) or hide (back) in this change. |
| `apply` | `() => void` | Show / hide `els` in the DOM. Safe to call more than once. Does nothing once the slide is unmounted. It follows the deck's step at call time, so a late call after more steps never shows a step the deck has gone back from. |

---
<!-- class: api -->

## Transition

A transition, as written in the frontmatter or a slide directive.

| Name | Type | Description |
| --- | --- | --- |
| `name` | `string` | Transition name, e.g. `pixelsort`. |
| `args` | `string[]` | Words after the name, e.g. `right` in `pixelsort right`. |
| `params?` | `Record<string, string \| number \| boolean>` | Constructor params for the transition class, e.g. `{ direction: "right" }`. |
| `duration?` | `number` | Seconds. Beats the deck's `duration`, loses to a slide's `<!-- duration -->`. |
| `ease?` | `TransitionEase` | Ease curve. Unset = the transition's default. |

### registerTransition()

```ts
function registerTransition(def: TransitionDef, aliases: string[] = []): void
```

Add a transition for every deck on the page. A def with the name of a
built-in replaces it. Call it before `run()`.

| Param | Description |
| --- | --- |
| `def` | The transition. |
| `aliases` | Other names for it. |

```js
import { registerTransition, run } from "@fand/glide";
import { Glitch } from "@vfx-js/transitions";

registerTransition({ name: "my_glitch", load: async () => Glitch });
run(md); // <!-- transition: my_glitch -->
```

### TransitionDef

A named transition for frontmatter, e.g. `transition: pixelsort right`.

| Name | Type | Description |
| --- | --- | --- |
| `name` | `string` | The name slides use, e.g. `transition: NAME`. |
| `load` | `load(): Promise<TransitionClass<any>>` | Load the transition class. Built-ins load `@vfx-js/transitions` on first use. |
| `parseArgs?` | `parseArgs?(args: string[]): TransitionParams \| undefined` | Turn frontmatter args into constructor params. |

### TransitionParams

```ts
type TransitionParams = Record<string, unknown>
```

Constructor params for a transition class.

---
<!-- class: api -->

## parse()

```ts
function parse(md: string): ParsedDeck
```

Parse a deck without showing it: frontmatter, slides and their HTML.
Needs no DOM.

| Param | Description |
| --- | --- |
| `md` | Markdown source, with frontmatter. |

```js
import { parse } from "@fand/glide";

const { meta, slides } = parse(md);
console.log(meta.title, slides.length);
```

### ParsedDeck

What `parse()` returns.

| Name | Type | Description |
| --- | --- | --- |
| `meta` | [`Frontmatter`](#25) | The frontmatter. |
| `slides` | [`Slide[]`](#24) | Every slide, hidden ones too. |
| `stepDefaults` | [`StepDefaults`](#23) | Defaults for `data-step` elements. |

### StepDefaults

Deck-wide defaults for `data-step` elements.

| Name | Type | Description |
| --- | --- | --- |
| `transition` | [`Transition`](#22) | `stepTransition`, with `transitionDefs` names expanded. |
| `duration` | `number` | `stepDuration` or the default. A duration in an element's `data-step` and the transition's own `duration` beat it, as with slides. |

---
<!-- class: api -->

## Slide

One slide, as `glide.slides` holds it.

| Name | Type | Description |
| --- | --- | --- |
| `index` | `number` | Its index in the deck, from 0. |
| `html` | `string` | Rendered HTML. The left column in `two-column`. |
| `htmlHead?` | `string` | two-column: leading headings of the left column, shown full width above both columns. |
| `htmlRight?` | `string` | two-column: the right column. |
| `transition` | [`Transition`](#22) | Transition into this slide. |
| `duration` | `number` | Seconds, for `transition`. |
| `transitionBack?` | [`Transition`](#22) | Used when going back from this slide. Unset = `transition` played in reverse. |
| `durationBack` | `number` | Seconds, when going back from this slide. |
| `layout` | [`Layout`](#24) | `<!-- layout -->` of this slide, else the deck layout. |
| `theme?` | `string` | `<!-- theme -->` of this slide. Unset = the deck theme. |
| `live?` | `boolean` | Re-capture every frame. Unset = automatic (on when the slide has &lt;script&gt;, &lt;video&gt;, &lt;canvas&gt;, &lt;iframe&gt; or a GIF). |
| `gpu?` | `boolean` | false: show as plain DOM above the GPU stage (no capture, no transition). Unset = automatic. |
| `hidden?` | `boolean` | `<!-- hide -->`: ←/→ skip it in the live deck. It stays in print / PDF and `#N` still opens it. |
| `section?` | `string` | Section name from `<!-- section: ... -->`. Later slides keep it until the next one. |
| `classes` | `string[]` | Classes from `<!-- class: a b -->`, added to the section after glide's own. This slide only. |
| `data` | `Record<string, string \| true>` | Other `<!-- key: value -->` directives. |

### Layout

```ts
type Layout = "normal" | "center" | "two-column"
```

Slide layout.

---
<!-- class: api -->

## Frontmatter

Deck options from the frontmatter.

| Name | Type | Description |
| --- | --- | --- |
| `title?` | `string` | Page title. |
| `lang?` | `string` | HTML `lang`, e.g. `ja`. |
| `description?` | `string` | From the `meta:` block: `<meta name="description">` and `og:description`. |
| `image?` | `string` | From the `meta:` block: `og:image` / `twitter:image`. Relative paths resolve against `url`. |
| `url?` | `string` | From the `meta:` block: public URL of the deck, for `og:url` and absolute `og:image`. |
| `theme?` | `string` | Deck theme. |
| `transition?` | [`Transition`](#22) | Deck transition. |
| `duration?` | `number` | Seconds, for `transition`. |
| `transitionBack?` | [`Transition`](#22) | For going back (`transition: zoom_in \| fade`). Unset = `transition` played in reverse. |
| `durationBack?` | `number` | For going back (`duration: 3 \| 1`). |
| `stepTransition?` | [`Transition`](#22) | Transition for `data-step` elements. Same syntax as `transition`. |
| `stepDuration?` | `number` | Seconds, for `data-step` elements. |
| `layout?` | [`Layout`](#24) | Deck layout. |
| `header` | [`HeaderItem[]`](#25) | Items shown at the top right. |
| `css?` | `string` | Extra stylesheet, relative to the markdown. |
| `template?` | `string` | HTML page the CLI puts the deck into (`<meta name="glide">` and `<div id="glide-root">`), relative to the markdown. |
| `scripts` | `string[]` | Scripts run once when the deck starts (also in print mode), relative to the markdown. `.mjs` loads as a module. |
| `seekBar?` | `boolean` | `seekBar: false` turns off the seek bar on the page counter. Unset = on. |
| `printSize?` | [`PrintSize`](#25) | Page size in px for print mode (`printSize: 960x540`). Unset = DEFAULT_PRINT_SIZE. |
| `shaderFiles` | `Record<string, string>` | Custom shaders from `transitionDefs`: name -&gt; path, relative to the markdown. |
| `transitionDefs` | `Record<string, Transition>` | Named transitions from `transitionDefs`, e.g. `melt: { type: pixelsort, ... }`. |
| `data` | `Record<string, string>` | Other keys. |

### HeaderItem

One `header:` item, shown at the top right.

| Name | Type | Description |
| --- | --- | --- |
| `text` | `string` | Shown text. |
| `url?` | `string` | Link target. Unset = plain text. |

### PrintSize

Page size in px.

| Name | Type | Description |
| --- | --- | --- |
| `width` | `number` | Width in px. |
| `height` | `number` | Height in px. |

---
<!-- class: api -->

## Constants

| Name | Value | Description |
| --- | --- | --- |
| `DEFAULT_THEME` | `"mocha"` | Theme when neither `RunOpts.theme` nor the frontmatter sets one. |
| `DEFAULT_TRANSITION` | `"swipe"` | Transition when the deck sets none. |
| `DEFAULT_DURATION` | `0.5` | Seconds, when the deck sets none. |
| `DEFAULT_STEP_TRANSITION` | `"crossfade"` | Step transition when the deck sets none. |
| `DEFAULT_STEP_DURATION` | `0.3` | Step seconds, when the deck sets none. |
| `DEFAULT_PRINT_SIZE` | `{ width: 1280, height: 720 }` | Print / PDF page size when the deck sets none. |

<!-- END API REFERENCE -->
