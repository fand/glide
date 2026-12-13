---
title: glide docs
lang: en
theme: latte
transition: crossfade
duration: 0.2
template: ./page.html
css: ./docs.css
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
<!-- layout: center -->

# glide

Markdown slideshow with GPU transitions.

Press `→` or click the right side to go on. The menu is on the left.

---

## Features

- Write slides in Markdown, split on `---`
- GPU transitions in WebGL, with HTML-in-Canvas
- Steps: show parts of a slide one by one
- Layouts, themes, raw HTML and slide scripts
- `glide build` for a static site, `glide pdf` for a PDF
- An HTML template for your own page, and a library API

This page is a glide deck too.

---

## Install and quick start

```sh
npm i -g @fand/glide
glide slide.md                 # dev server with live reload (opens the browser)
glide build -o out slide.md    # static HTML in ./out
glide pdf slide.md             # PDF in ./slide.pdf (needs Chrome)
```

`slide.md`:

```md
# First slide

---

# Second slide
```

- Node.js 20+ for the CLI.
- Browser: GPU transitions need Chrome 157+ (HTML-in-Canvas). Other browsers use a slower fallback; `--no-gpu` turns transitions off.

---
<!-- section: CLI -->

## Commands and options

```sh
glide <file.md>                  # dev server with live reload
glide build [-o DIR] <file.md>   # static HTML in DIR (default ./out)
glide pdf [-o FILE] <file.md>    # PDF with headless Chrome (default ./<name>.pdf)
```

| Option | Meaning |
| --- | --- |
| `-p, --port <n>` | Dev server port (default `3000`) |
| `--host` | Listen on all interfaces |
| `--no-open` | Do not open the browser |
| `--no-gpu` | Turn off WebGL transitions |
| `-t, --theme <name>` | Theme (beats the frontmatter) |
| `-o, --out <path>` | Build output dir, or the PDF file |
| `--chrome <path>` | Chrome binary for `glide pdf` |
| `--export <dir>` | Same as `glide build -o <dir>` |
| `-h, --help` / `-v, --version` | Help / version |

---

## glide build

`glide build -o out slide.md` writes a self-contained folder: `index.html`, `glide.js`, `assets/`.

- It copies local files the slides load (`img`, `video`, `audio`, `source`, `track`, `script`, `iframe`, `link`, `embed`, `object`, markdown images) into `assets/`.
- A copied HTML page (iframe) keeps its own relative links, so those files must be referenced from the markdown too, or kept next to it by hand.
- It opens from `file://`, but without transitions: browsers treat each local file as cross-origin, so the canvas capture drops images. Serve the folder over http to get transitions.

---

## PDF export

`glide pdf slide.md` prints every slide as one page with headless Chrome (or Chromium / Edge).

- It looks for Chrome at `--chrome <path>`, then `CHROME_PATH`, then the usual install paths.
- It prints once the deck is [ready](#52): fonts, images and video frames of every slide, and the deck scripts, including async ones. After 30s it prints anyway, with a warning.
- The page size comes from `printSize` (alias `print_size`) in the frontmatter, in px. Default `1280x720`.

```yaml
---
printSize: 960x540
---
```

---

## Print from the browser

- Press `⌘P` / `Ctrl+P` in the deck. glide swaps in the print view (every slide as a page), waits for images and fonts, then opens the Print dialog. The deck comes back on the same slide afterwards.
- File > Print in the menu also works, but images that have not loaded yet may be missing. Use the key or `?print` instead.
- Open the deck with `?print` in the URL (e.g. `http://localhost:3000/?print`) to see all slides stacked as pages. Try it on [this deck](./?print).

Limits of print mode:

- Slide `<script>`s do not run, so canvases drawn by scripts are blank.
- Videos show their poster or first frame. No transitions. All steps show.
- A slide taller than the page is scaled down to fit.

---

## Embed in a page

Add `?embed` to the deck URL and put it in an iframe, e.g. in a blog post:

```html
<iframe src="https://example.com/my-talk/?embed"
  style="width:100%;aspect-ratio:16/9;border:0"
  loading="lazy" allowfullscreen></iframe>
```

- A bar at the bottom right has prev / next, the page counter, fullscreen and a link that opens the deck in a new tab at the current slide. `allowfullscreen` is needed for the fullscreen button.
- Keys work once the iframe has focus (click it). Click and swipe turn pages as usual.
- The GPU stage starts on the first hover, click or key, so a page with many decks does not run out of WebGL contexts. The first page turn may be a cut. Off screen, the deck stops capturing frames.
- `#N` picks the first slide: `?embed#5`. With the library, pass `run(md, { embed: true })`.

---
<!-- section: Markdown -->

## Writing slides

Slides split on `---` lines (ignored inside code fences). The frontmatter at the top sets deck-wide options.

```md
---
title: My talk
theme: mocha
transition: swipe
---

# First slide

---
<!-- transition: swipe left -->
<!-- layout: center -->

# Second slide
```

---

## Frontmatter keys (1/2)

| Key | Meaning |
| --- | --- |
| `title` | Page title |
| `lang` | HTML `lang`, e.g. `ja`. Default `en` |
| `meta` | Description, OG image, URL. See [Meta tags](#19) |
| `theme` | Deck theme. Default `mocha` |
| `transition` | Deck transition. Default `swipe` |
| `duration` | Transition length in seconds. Default `0.5` |
| `stepTransition`, `stepDuration` | Defaults for [steps](#22) |
| `layout` | Default layout. Default `normal` |

---

## Frontmatter keys (2/2)

| Key | Meaning |
| --- | --- |
| `css` | Extra stylesheet, relative to the md |
| `template` | HTML page the deck goes into. See [HTML template](#42) |
| `script` | Scripts run once at deck start. See [Deck scripts](#39) |
| `header` | Items shown at the top right |
| `printSize` | PDF page size, e.g. `960x540`. Default `1280x720` |
| `transitionDefs` | Named transitions and custom shaders |

```yaml
header:
  - Kyoto.js
  - [GitHub](https://github.com/fand/glide)
```

---

## Slide directives

Put them at the top of a slide. They override the frontmatter.

| Directive | Meaning |
| --- | --- |
| `<!-- transition: NAME ARGS -->` | Transition into this slide |
| `<!-- duration: N -->` | Its length in seconds |
| `<!-- layout: ... -->` | `normal`, `center`, `two-column` |
| `<!-- theme: ... -->` | Theme of this slide |
| `<!-- live -->` | Re-capture every frame. See [GPU stage](#40) |
| `<!-- gpu: false -->` | Keep the slide out of the GPU stage |
| `<!-- hide -->` | Skip while presenting |
| `<!-- section: NAME -->` | Name a section |

---

## hide and section

`<!-- hide -->` (or `<!-- hide: true -->`):

- ←/→, swipe, Home/End skip the slide while presenting.
- It stays in print / PDF and keeps its page number, and `#N` still opens it.

`<!-- section: NAME -->`:

- The slide and every slide after it get `data-section="NAME"` on their `<section class="slide">`, until the next `section` directive. `<!-- section -->` with no name clears it.
- The name shows at the bottom left (`.section-label`), outside the transition. `#glide` also gets `data-section` for the current slide.
- This menu is built from the sections.

---

## Layout: normal

```md
<!-- layout: normal -->
```

The default. Content starts at the top left.

Set the deck default with `layout:` in the frontmatter, and override it per slide.

---
<!-- layout: center -->

## Layout: center

```md
<!-- layout: center -->
```

Everything in the middle, text centered.

Good for titles and short statements.

---
<!-- layout: two-column -->

## Layout: two-column

`|||` splits the slide into left and right.

```md
<!-- layout: two-column -->

## Title

Left

|||

Right
```

|||

Headings at the top of the left side span both columns, like the title above.

To keep a heading in the left column, put text before it.

---
<!-- theme: mocha -->

## Themes

This slide uses `<!-- theme: mocha -->`. The rest of this deck uses `latte`.

- Catppuccin: `mocha` (default), `macchiato`, `frappe`, `latte`
- glide v1 colors: `red_white`, `red_black`, `blue_white`, `blue_black`, `yellow_white`, `yellow_black`, `green_white`, `green_black`, `black_white`, `black_red`

Set the deck theme with `theme:` (or `glide -t <name>`, which beats it), and a slide's with `<!-- theme: ... -->`.

---

## Links, raw HTML, utility classes

- Markdown links open in a new tab, like Slidev. Links starting with `.`, `/` or `#` (e.g. `[next](#3)`) stay in the tab. To choose yourself, write `<a href="..." target="...">`.
- Raw HTML works:

```html
<img src="cat.gif" class="center w-60">
```

- Utility classes: `center`, `w-20` `w-30` `w-40` `w-60` `w-70` `w-80` `w-100`.

---

## Meta tags

The `meta:` block adds `<meta name="description">`, Open Graph (`og:*`) and Twitter card (`twitter:*`) tags. `og:title` comes from `title`. `url` also adds `<link rel="canonical">`.

```yaml
---
title: My talk
meta:
  description: GPU transitions for Markdown slides
  image: ./cover.png
  url: https://example.com/my-talk/
---
```

SNS crawlers need an absolute `og:image`, so a relative `image` is resolved against `url`. End `url` with `/` (or `index.html`). `glide build` copies a local `image`, like `css`.

---
<!-- section: Navigation -->

## Keys, click, touch, URL

| Action | Input |
| --- | --- |
| Next | `→` `l` `Space` `PageDown`, or click the right side |
| Prev | `←` `h` `PageUp`, or click the left side |
| First / last | `Home` / `End` |
| Scroll a tall slide | `↓` `j` / `↑` `k`, or the mouse wheel |
| Touch | Swipe left / right; tap the right / left side |

- Next shows the next [step](#22) first, if any. Prev hides the last shown step first.
- At the top or bottom of a tall slide, the wheel scrolls the page around it (e.g. a blog with the deck in an iframe).
- A vertical swipe scrolls a tall slide. A touch that moves more than 10 px is not a tap.
- `#N` in the URL opens slide N; `#N.S` opens it with S steps shown.
- `f`: fullscreen (`Esc` exits). `?`: show the keys; any key or click closes it.
- `⌘P` / `Ctrl+P`: print all slides. Works even while a text field has focus.

---

## Interactive elements and focus

- Clicks on links, form controls, `canvas`, `video`, `audio`, `iframe`, `summary`, `label`, elements with `tabindex`, and anything inside `[data-glide-interactive]` do not turn the page, by click, tap or swipe.
- Neither does a drag (text selection, slider).
- Keys go to a focused text field, slider or select, and `Space` / `Enter` to a focused button or link. Press `Esc` to give the keys back to the deck.
- Inside `[data-glide-interactive]`, the deck ignores all keys. This menu uses it.

---
<!-- section: Steps -->
<!-- layout: two-column -->

## Steps

Mark parts of a slide with `data-step` in raw HTML. Press `→` to show them one by one.

```html
<ul>
  <li data-step>One</li>
  <li data-step>Two</li>
  <li data-step="glitch 1s">Three</li>
</ul>
```

|||

<ul>
  <li data-step>One</li>
  <li data-step>Two</li>
  <li data-step="glitch 1s">Three</li>
</ul>

---

## data-step syntax

The value is `[N] [NAME ARGS...] [Ds]`, all parts optional: `data-step`, `data-step="3"`, `data-step="glitch"`, `data-step="2 swipe up"`, `data-step="2 tile hex 8 0.4s"`, `data-step="0.5s"`.

- `N` (a positive integer): the step number. Elements with the same number show together. Without it: the previous step element's number + 1 (document order); the first one is 1.
- `NAME ARGS`: the transition, same syntax as `<!-- transition: NAME ARGS -->`.
- `Ds`: the duration in seconds (`0.6s`, `.5s`, `1s`).
- With several elements in one step, the first one (document order) that sets each wins.

---

## Markdown inside steps

Markdown inside an HTML block needs a blank line after the opening tag and before the closing tag (CommonMark):

```md
<div data-step>

- **Markdown** works here

</div>
```

Hidden elements use `visibility: hidden`, so the layout does not move.

---

## Step defaults and limits

- Deck defaults in the frontmatter: `stepTransition` (default `crossfade`, also as a [params block](#33) or a `transitionDefs` name) and `stepDuration` (default `0.3`).
- The transition runs only over the boxes of the elements that change. Anything that overlaps those boxes gets the effect too.
- `datamosh`, `jpeg_glitch` and `pixelsort` can't run on part of a slide; they fall back to `crossfade` with a warning.
- Steps show at once, with no animation, without HTML-in-Canvas, on `gpu: false` and parked slides, with `--no-gpu`, and with reduced motion.

---

## Step navigation and print

- Next shows the next step, then goes to the next slide. Prev hides the last shown step, then goes to the previous slide with all its steps shown.
- `Home` / `End`, `goto(i)` and `#N` open a slide at step 0. `#N.S` opens slide N with S steps shown; the hash follows every step.
- Print (`?print`, `⌘P`, `glide pdf`) shows all steps.
- From script: `deck.step` is the number of steps shown on the current slide, `deck.steps` its step count. `deck.on("step", fn)` calls `fn({ slide, from, to, direction })` when a step shows or hides.

---
<!-- section: Transitions -->
<!-- transition: swipe up -->

## Setting transitions

Set them per deck (frontmatter) or per slide (directive). A slide's transition plays when you move to it; moving back plays it in reverse.

```md
---
transition: swipe
duration: 0.5
---
<!-- transition: swipe up -->
<!-- duration: 1 -->
```

This slide uses `swipe up`. Unknown names fall back to `crossfade`. `duration` is in seconds (default `0.5`).

Transitions run in WebGL on [VFX-JS](https://github.com/fand/vfx-js). Other browsers than Chrome 157+ use a slower fallback, where animated GIFs and videos do not move.

---
<!-- transition: zoom -->

## Built-in transitions (1/5)

This slide came in with `zoom`.

| Name | Aliases | What it does |
| --- | --- | --- |
| `crossfade` | | Fades the old slide into the new one. |
| `fade` | | Fades the old slide out fully, then fades the new one in. |
| `swipe` (default) | `slide` | Slides the new slide in. Arg `left` (default), `right`, `up`, `down` is the way the content moves. |
| `zoom` | | The old slide shrinks into the center while the new one grows out of it. |
| `none` | | No animation. |

---
<!-- transition: zoom_in -->

## Built-in transitions (2/5)

This slide came in with `zoom_in`.

| Name | Aliases | What it does |
| --- | --- | --- |
| `zoom_blur` | `zoom-blur` | Crossfade with a radial blur and RGB split that peaks halfway. |
| `zoom_in` | `zoom-in` | Both slides zoom in while they crossfade, with a radial blur and RGB split. |
| `crosszoom` | `cross-zoom` | Crossfade through a zoom blur toward the center that peaks halfway. |

`zoom_in` args: zoom center as `x y` in 0–1 from the top left (default `0.5 0.5`), or words `left`, `right`, `top`, `bottom`, `center` (`zoom_in top-left`). Arg `mirror` fills the space around the small new slide with its mirror image. Params `x`, `y`, `zoom` (default `3`), `mirror` (default `false`).

---
<!-- transition: pixelsort -->

## Built-in transitions (3/5)

This slide came in with `pixelsort`.

| Name | Aliases | What it does |
| --- | --- | --- |
| `glitch_slide` | `glitch-slide` | Rows slide sideways with RGB split; the slide swaps halfway. |
| `glitch` | | Jittery RGB-split offsets; the slide swaps halfway. |
| `datamosh` | | Hard cut through a datamosh: blocks smear, hold for 25% of `duration`, then heal. Arg: block size in px (default `32`). |
| `pixelsort` | | The old slide melts into sorted pixel streaks, and the new one sorts back out. Arg `up` (default), `down`, `left`, `right`. |

---
<!-- transition: lens_distortion -->

## Built-in transitions (4/5)

This slide came in with `lens_distortion`.

| Name | Aliases | What it does |
| --- | --- | --- |
| `distort_fade` | `distort-fade` | Crossfade while noise warps the content, peaking halfway. |
| `jpeg_glitch` | `jpeg-glitch` | Hard cut through a real JPEG glitch. Params `iterations` (default `4`), `quality` (0–1, default `0.1`). |
| `lens_distortion` | `lens-distortion`, `lens` | A lens warp grows from the center, swaps the slide at the peak and relaxes. Params `strength` (default `1`), `dispersion` (default `0.6`), `zoom` (default `3`). |

---
<!-- transition: tile -->

## Built-in transitions (5/5)

This slide came in with `tile`.

| Name | Aliases | What it does |
| --- | --- | --- |
| `pixel_scan` | `pixel-scan` | A front of glowing pixel cells takes the old slide away. Arg `right` (default), `left`, `up`, `down`, `center`. Param `blackout` (default `true`). |
| `pixel_stretch` | `pixel-stretch` | The old slide stretches into vertical streaks from the top down. |
| `slit_scan` | `slit-scan` | A scan line smears the old slide into stripes with RGB lag. |
| `tile` | | The old slide splits into tiles that shrink away. Args in any order: direction `center` (default), `left`, `right`, `up`, `down`; shape `hex` (default) or `square`; tile count (default `12`). Param `shadow` (default `0.5`). |

---
<!-- transition: melt -->

## Params and transitionDefs

This slide came in with `melt`. Write a transition as a block to pass params by name, and name it under `transitionDefs:` to reuse it:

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

- `type` is the transition; `duration` and `ease` (`smoothstep` or `linear`) set the timing. Other keys go to the [VFX-JS transition](https://github.com/fand/vfx-js/blob/main/docs/TRANSITION.md) (`direction`, `blockSize`, `amount`, ...).
- The same block works as `transition:` in the frontmatter.
- Params by name win over words (`pixelsort up` with `direction: right` sorts right).
- A slide's `<!-- duration -->` beats the transition's `duration`, which beats the deck's.

---
<!-- transition: zoom_in | fade -->
<!-- duration: 1.5 | 0.5 -->

## Going back

Going back plays the transition in reverse. Write `forward | back` to use another one. This slide uses:

```md
<!-- transition: zoom_in | fade -->
<!-- duration: 1.5 | 0.5 -->
```

Press `←` to leave it with a fade.

- Works in the frontmatter too (`transition: swipe | fade`). A slide's sides override the deck's one by one: `<!-- transition: | fade -->` keeps the deck's forward transition.
- An empty back side (`<!-- transition: zoom_in | -->`) plays `zoom_in` in reverse, even if the deck sets a back transition.
- Back duration: the slide's, then the back transition's own `duration`, then the deck's.

---
<!-- transition: wipe -->

## Custom shaders

This slide came in with `wipe`, from [`wipe.frag`](https://github.com/fand/glide/blob/main/examples/wipe.frag). Name shader files under `transitionDefs:`:

```yaml
transitionDefs:
  wipe: ./wipe.frag
  burn: ./shaders/burn.glsl
```

Then use them like built-ins: `<!-- transition: wipe -->`.

- The files must be inside the markdown's folder. The CLI puts them in the page, so `glide build` output needs no extra files. Edits reload in `glide slide.md`.
- A custom name hides a built-in of the same name. Custom transitions take no args.
- If a shader fails to compile, glide logs the error and cuts to the next slide.

---

## Writing a shader

A GLSL ES 3.0 body that defines `vec4 transition(vec2 uv, float t)`:

```glsl
const float EDGE = 0.1;

vec4 transition(vec2 uv, float t) {
  float d = (uv.x + uv.y) * 0.5;
  float p = t * (1.0 + 2.0 * EDGE) - EDGE;
  float m = smoothstep(p - EDGE, p + EDGE, d);
  return mix(readTo(uv), readFrom(uv), m);
}
```

- `uv` is 0..1, origin at the bottom left. `t` goes 0 → 1, already eased; going back plays it in reverse for you.
- `readFrom(uv)` (old) and `readTo(uv)` (new) return premultiplied colors; outside 0..1, transparent black. `inRange(uv)` tells if a point is inside.
- Uniforms: `t`, `reverse`, `resolution` (px), `time` (s). Do not declare your own, or write `#version` / `precision`.
- Return a premultiplied color. Transparent areas show the page behind the deck.

---
<!-- section: Interactive slides -->

## Slide scripts

Every slide is plain HTML, so it can hold video, iframes, canvases, forms and its own `<script>`. glide runs a slide's scripts each time the slide mounts (its DOM is rebuilt every time), in document order:

- Inline scripts run on every mount. Classic ones are wrapped in a `{ }` block, so top-level `let` / `const` do not clash with the last mount. `function` declarations inside them are not global.
- External scripts (`<script src>`) load once per page and are skipped on later mounts.
- A classic script waits for the external scripts above it, so an external `p5.js` followed by an inline script works. Module scripts run when they are ready.
- The section fires `glide:mount` (after its scripts start) and `glide:unmount` (before it is removed). With a transition, the old slide is unmounted after its last frame has been captured.

---
<!-- layout: two-column -->

## currentSlide and onUnmount

```html
<canvas width="320" height="320"></canvas>
<script>
  const slide = Glide.currentSlide();
  const ctx = slide.querySelector("canvas")
    .getContext("2d");
  const loop = (now) => {
    const a = now / 500;
    ctx.clearRect(0, 0, 320, 320);
    ctx.fillStyle = "#8839ef";
    ctx.fillRect(140 + Math.cos(a) * 100,
      140 + Math.sin(a) * 100, 40, 40);
    raf = requestAnimationFrame(loop);
  };
  let raf = requestAnimationFrame(loop);
  Glide.onUnmount(() =>
    cancelAnimationFrame(raf));
</script>
```

|||

<canvas width="320" height="320" class="docs-demo"></canvas>
<script>
  const slide = Glide.currentSlide();
  const ctx = slide.querySelector("canvas")
    .getContext("2d");
  const loop = (now) => {
    const a = now / 500;
    ctx.clearRect(0, 0, 320, 320);
    ctx.fillStyle = "#8839ef";
    ctx.fillRect(140 + Math.cos(a) * 100,
      140 + Math.sin(a) * 100, 40, 40);
    raf = requestAnimationFrame(loop);
  };
  let raf = requestAnimationFrame(loop);
  Glide.onUnmount(() =>
    cancelAnimationFrame(raf));
</script>

`Glide.currentSlide()` is the `<section>` being mounted. `Glide.onUnmount()` runs when it leaves: stop loops, `p5.remove()`, ...

With the npm package, import `currentSlide` and `onUnmount`.

---

## Deck scripts

`script:` in the frontmatter runs files once for the whole deck, whatever slide you open first. Paths are relative to the md.

```yaml
script:
  - ./bg.js
  - ./bg-sync.mjs
```

- They run in order, after the deck is in the DOM, in normal and print mode.
- `.js` loads as a classic script. Use `window.glide` for the deck.
- `.mjs` loads as a module. If its default export is a function, glide calls it with the deck. A returned function runs on `deck.destroy()`.
- If the default export returns a promise, the next script and [`deck.ready`](#52) wait for it. Its value is the cleanup function.
- Module scripts do not load on `file://`. `glide build` copies the scripts, not the files they `import`.

---

## GPU stage: live capture

Transitions work on a capture of the slide.

- glide re-captures every frame while the slide has `video`, `canvas`, `iframe`, a GIF, SMIL, a running CSS animation, or right after user input.
- Each capture costs one full-screen texture upload per frame. Set `<!-- live: false -->` to stop that, or `<!-- live -->` to force it.
- Canvases (2D, WebGL, p5.js, three.js) stay in the GPU stage. Chrome draws a nested canvas at the wrong size or clips it; vfx-js redraws each canvas over the capture at its layout size. Elements stacked above a canvas are hidden by that redraw.

---

## Parking and gpu

Some content cannot be shown live in the GPU stage. glide then **parks** the slide: while idle it moves out of the stage into a plain-DOM layer above it, where it plays and takes input normally. Before the next transition it moves back, and one capture lands. Iframes do not reload; video, typed text and scroll positions carry over.

Parked:

- cross-origin iframes (YouTube, ...): black during the transition;
- without HTML-in-Canvas: also video, canvases, iframes, GIFs, SMIL, scripts and interactive content;
- if the browser does not send clicks into HTML-in-Canvas (older Chrome): slides with form controls, iframes, audio, `<canvas>`, `<script>`, `[onclick]` or `[data-glide-interactive]`.

Override per slide: `<!-- gpu: false -->` keeps it in the plain-DOM layer the whole time (transitions into and out of it are cuts); `<!-- gpu: true -->` keeps it in the GPU stage even while idle.

---
<!-- section: HTML template -->

## HTML template: when to use it

`template:` names an HTML page (relative to the md) for `glide`, `glide build` and `glide pdf` to put the deck into. Use it for:

- Tags in `<head>` that glide does not write: favicon, web fonts, `theme-color`, `rel="author"`, analytics.
- Markup or scripts that must run before the deck starts, e.g. a loading screen.
- Scripts that run once after the deck exists, without a separate file.

| You want | Use instead |
| --- | --- |
| Description, OG image, canonical URL | the `meta:` block |
| An extra stylesheet | `css:` |
| Deck-wide scripts that get the deck | `script:` |

---

## Placeholders

```html
<!doctype html>
<html lang="en">
  <head>
    <meta name="glide">
    <link rel="icon" href="./favicon.png">
  </head>
  <body>
    <div id="glide-root"></div>
  </body>
</html>
```

- `<meta name="glide">` becomes charset, viewport, `<title>`, the meta tags and a base style. Tags the template already has before `#glide-root` are left out: `<meta charset>`, viewport, `<title>`, a `<meta>` with the same `name` / `property`, `<link rel="canonical">`.
- The deck mounts into `<div id="glide-root"></div>`, and glide's scripts go right after it.
- `<html lang>` in the template wins over `lang:`.

---

## Page structure

```html
<body>
  <!-- 1. Runs before the deck exists: loading screen, ... -->
  <div id="glide-root"></div>   <!-- 2. The deck mounts here. -->
  <!-- glide's scripts: window.glide = Glide.run(...) -->
  <!-- 3. Runs once window.glide is set. -->
</body>
```

- `#glide` is `position: fixed` and fills the window. Give overlays a `position: fixed` and a `z-index`.
- Below `#glide-root`, `window.glide` is the [deck](#51): `glide.current`, `glide.slides`, `glide.on("change", ...)`, ...
- URLs in the template resolve against the page (the md's folder), not the template's folder.
- `glide` reloads when the template changes.

---

## Recipes: head tags

Favicon, fonts, theme color:

```html
<head>
  <meta name="glide">
  <link rel="icon" href="./favicon.png">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&display=swap">
  <meta name="theme-color" content="#1e1e2e">
</head>
```

Analytics:

```html
<script defer data-domain="example.com" src="https://plausible.io/js/script.js"></script>
```

To track slide views, call `glide.on("change", ...)` in a script below `#glide-root`.

---

## Recipe: loading screen

A cover above `#glide-root` shows from the first paint and hides the deck until [`glide.ready`](#52) resolves.

```html
<div id="loading" role="status">Loading...</div>
<style>
  #loading { position: fixed; inset: 0; z-index: 10; background: #000;
             display: grid; place-items: center; }
  #loading.done { opacity: 0; pointer-events: none;
                  transition: opacity 0.4s; }
  html.glide-print #loading, #loading[hidden] { display: none; }
  @media print { #loading { display: none; } }
</style>
<div id="glide-root"></div>
<script>
  const loading = document.getElementById("loading");
  if (glide.print) loading.hidden = true;
  else glide.ready.then(() => loading.classList.add("done"));
</script>
```

---

## Template: print and PDF

Template scripts and markup are on the page in every mode, including `?print`, `⌘P` / `Ctrl+P` and `glide pdf`. Covers and overlays must step aside:

- `?print` and `glide pdf`: check `new URLSearchParams(location.search).has("print")`, or `glide.print` below `#glide-root`.
- `⌘P` in a live deck: glide adds the class `glide-print` to `<html>` while the print view is up. Hide overlays with `html.glide-print #my-overlay { display: none; }` and `@media print`.
- `glide pdf` waits for [`deck.ready`](#52), not for template scripts. Draw what the PDF needs in a deck script that returns a promise.

---

## Template: glide build

`glide build` writes the merged page as `index.html`. The template itself is not copied.

- Local files the template loads (`src` / `href` / `poster` / `data` of `img`, `script`, `link`, ...) are copied. A file inside the md's folder keeps its path; a file outside it goes to `assets/`.
- `<a href>` is a link, not a file the page loads, so it is not copied.
- Not followed: URLs in inline `<style>` / `<script>`, CSS `url()` in a stylesheet, and `import` in a module.
- For files a script imports: list them all under `script:`, bundle them into one file, or import from a URL (an import map in `<head>` can give it a short name).

---

## Template errors

| Message | Fix |
| --- | --- |
| `missing placeholder <meta name="glide">` | Add it in `<head>`. A placeholder inside a comment does not count. |
| `missing placeholder <div id="glide-root"></div>` | Add an empty one in `<body>`, with `id` as its only attribute. |
| `placeholder ... appears 2 times; keep one` | Each placeholder must appear once. |
| `<meta name="glide"> must come before <div id="glide-root"></div>` | Move the meta into `<head>`. |
| `cannot read '...'` / `must be a local file` | Check the path; it is relative to the md. URLs are not supported. |

Messages start with `template:`. `glide build` and `glide pdf` stop; `glide` shows the error in the page and reloads when you fix the file.

---
<!-- section: Library API -->

## run()

```js
import { run } from "@fand/glide";

const md = await fetch("./slide.md").then((r) => r.text());
const deck = run(md, { theme: "mocha", baseUrl: "./", transitions: true });
```

| Option | Meaning |
| --- | --- |
| `root` | Element to mount into. Default `document.body` |
| `theme` | Theme name. Beats the frontmatter |
| `baseUrl` | Base URL for relative paths in the markdown. Default: the page URL |
| `hash` | Sync the slide number with `location.hash`. Default `true` |
| `transitions` | Run WebGL transitions. Default `true` |
| `shaders` | Custom shaders: `{ wipe: src }` |
| `print`, `embed` | Print / embed mode. Default: from `?print` / `?embed` |

`run()` does not read `template:`; you own the page.

---

## The deck object

| Member | Meaning |
| --- | --- |
| `current` | Index of the current slide (0-based) |
| `step`, `steps` | Steps shown on the current slide, and its step count |
| `currentSlide` | The `<section>` on screen |
| `slides`, `length`, `meta` | Parsed slides, their count, the frontmatter |
| `el` | The `#glide` element |
| `print`, `embed` | True in print / embed mode |
| `next()`, `prev()`, `goto(i)` | Navigate. `goto` opens a slide at step 0 |
| `on(name, fn)` | Listen for an [event](#53). Returns a function that removes it |
| `ready` | Promise: the first screen is complete |
| `destroy()` | Remove the deck and its listeners |

---

## deck.ready

A promise that resolves once the first screen is complete:

- the `css:` stylesheet and fonts,
- the images (decoded) and videos (first frame) of the slide on screen. In print mode, every slide's. Lazy images and `preload="none"` videos are skipped, except in print mode,
- the deck scripts, including the promises their default exports return,
- the GPU stage. Not in embed mode, which starts it on the first input.

A file that fails to load counts as done. Then glide sets `data-ready` on `#glide` (`#glide-print` in print mode) and `data-glide-ready="1"` on `<html>`. If the deck is destroyed first, `deck.ready` rejects with an `AbortError`.

---

## Events

`deck.on(name, fn)` calls `fn(detail)` and returns a function that removes the listener. `deck.destroy()` removes them all.

| Name | When | Detail |
| --- | --- | --- |
| `transition` | The animation of a slide change starts. Not on a cut. | `{ from, to, direction, name, duration, ease, reverse }` |
| `change` | The new slide is the only one shown: when the transition ends, or right away on a cut. | `{ from, to, direction, step }` |
| `step` | A step shows or hides. | `{ slide, from, to, direction }` |

The first slide fires nothing: use `deck.ready`. Nothing fires in print mode. A listener that throws is logged and does not stop the others.

---

## Event order

- With a transition: the new slide mounts (`glide:mount`), then `transition`, then `change` when the animation ends. On a cut (`none`, `duration: 0`, `gpu: false`, `--no-gpu`, reduced motion, a shader that fails to load): `change` only.
- To move with the transition, use `transition`. To reach the new slide's DOM early, use `glide:mount`.
- Fast keys: A → B → C gives `transition` (B), `transition` (C), then one `change` (C) with `from` = A. A → B → A gives a `change` with `from === to`.
- `deck.current` and the hash change before either event. `change.step` is `deck.step` when it fires.
- `duration` is in seconds. `ease` is `"smoothstep"`, `"linear"` or a function. `name` is after aliases and `transitionDefs`, e.g. `swipe`.

---

## Example: bg-sync.mjs

A deck script that moves a shared background (`#bg`, outside the slides) with the transitions:

```js
const ease = (e, x) =>
  typeof e === "function" ? e(x) : e === "linear" ? x : x * x * (3 - 2 * x);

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
      const p0 = pos, t0 = performance.now();
      const tick = (now) => {
        const x = Math.min((now - t0) / 1000 / duration, 1);
        place(p0 + (to - p0) * ease(e, x));
        if (x < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }),
    deck.on("change", ({ to }) => { cancelAnimationFrame(raf); place(to); }),
  ];
  return () => { cancelAnimationFrame(raf); for (const off of offs) off(); };
}
```

---

## registerTransition

Add a transition for every deck:

```js
import { registerTransition } from "@fand/glide";

registerTransition({
  name: "my-fade",
  load: async () => MyTransition,
  parseArgs: (args) => ({ direction: args[0] }),
});
```

- `load` returns a [VFX-JS transition class](https://github.com/fand/vfx-js/blob/main/docs/TRANSITION.md), e.g. a `ShaderTransition` subclass or a preset from `@vfx-js/transitions`.
- `parseArgs` (optional) turns the words after the name into constructor params.
- An optional second argument lists aliases: `registerTransition(def, ["myfade"])`.
- For one deck only, pass shader sources instead: `run(md, { shaders: { wipe: src } })`.

---
<!-- layout: center -->

## Links

[GitHub](https://github.com/fand/glide) · [Examples](https://github.com/fand/glide/tree/main/examples) · [Changelog](https://github.com/fand/glide/blob/main/CHANGELOG.md)

MIT License
