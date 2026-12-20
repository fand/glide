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

See also: [PDF export](https://github.com/fand/glide#pdf-export) in the README.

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

See also: [Embed in a page](https://github.com/fand/glide#embed-in-a-page) in the README.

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

Unknown names fall back to `crossfade`. See also: [what each transition does](https://github.com/fand/glide#transitions).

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

See also: [Scripts guide](https://github.com/fand/glide/blob/main/docs/scripts.md), [What the GPU stage can show](https://github.com/fand/glide#what-the-gpu-stage-can-show).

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

## Library API

```js
import { run } from "@fand/glide";

const glide = run(md, { theme: "mocha" });
await glide.ready;
glide.on("change", ({ from, to }) => {});
```

| Option | Meaning |
| --- | --- |
| `root` | Mount element. Default `document.body` |
| `theme` | Beats the frontmatter |
| `baseUrl` | Base for relative paths |
| `hash` | Sync with `location.hash` |
| `transitions` | `false` turns them off |
| `shaders` | `{ wipe: src }` |
| `print`, `embed` | Force a mode |

---

## The glide object

`run()` returns the glide object (type `Glide`). In a page built by the CLI it is `window.glide`.

| Member | Meaning |
| --- | --- |
| `current`, `length` | Slide index (0-based), count |
| `step`, `steps` | Steps shown, step count |
| `currentSlide`, `el` | The `<section>` on screen, `#glide` |
| `slides`, `meta` | Parsed slides, frontmatter |
| `next()`, `prev()`, `goto(i)` | Navigate |
| `ready` | Resolves when the first screen is complete |
| `on(name, fn)` | Listen for `transition`, `change` or `step` |
| `destroy()` | Remove the deck |

See also: [Events](https://github.com/fand/glide/blob/main/docs/scripts.md#events), [Ready](https://github.com/fand/glide#ready), [Custom transitions](https://github.com/fand/glide#custom-transitions).

---
<!-- layout: center -->

## Links

[GitHub](https://github.com/fand/glide) · [Examples](https://github.com/fand/glide/tree/main/examples) · [Changelog](https://github.com/fand/glide/blob/main/CHANGELOG.md)

MIT License
