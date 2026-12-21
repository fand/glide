# Markdown guide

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

Slides split on `---` lines (ignored inside code fences).

## Frontmatter

- `title`
- `lang`: HTML `lang`, e.g. `ja`; default `en`
- `meta`: description, OG image, URL; see [Meta tags](#meta-tags)
- `theme`, `layout`: deck defaults; see [Layouts](#layouts) and [Themes](#themes)
- `transition`, `duration` (seconds): see [Transitions](transitions.md)
- `transitionDefs`: named transitions and custom shaders; see [Transition params](transitions.md#transition-params) and [Custom transitions](transitions.md#custom-transitions)
- `stepTransition`, `stepDuration`: see [Steps](#steps)
- `css`: extra stylesheet, relative to the md
- `template`: HTML page the deck goes into; see the [HTML template guide](template.md)
- `script`: scripts run once at deck start; see [Deck scripts](scripts.md#deck-scripts)
- `header`: items shown at the top right
- `printSize`: PDF page size, e.g. `960x540`; see [PDF export](cli.md#pdf-export)
- `seekBar`: `false` turns off the [seek bar](#seek-bar)

## Slide directives

Write them at the top of a slide. They override the frontmatter.

- `<!-- transition: NAME ARGS -->`
- `<!-- duration: N -->`: `A | B` for a different back one; see [Going back](transitions.md#going-back)
- `<!-- layout: ... -->`, `<!-- theme: ... -->`
- `<!-- live -->`, `<!-- gpu: false -->`: see [What the GPU stage can show](transitions.md#what-the-gpu-stage-can-show)
- `<!-- hide -->` (or `<!-- hide: true -->`): ←/→, swipe, Home/End skip the slide while presenting. It stays in print / PDF and keeps its page number, and `#N` still opens it.
- `<!-- section: NAME -->` names a section. The slide and every slide after it get `data-section="NAME"` on their `<section class="slide">`, until the next `section` directive. `<!-- section -->` with no name clears it. The name shows at the bottom left (`.section-label`), outside the transition. `#glide` also gets `data-section` for the current slide.
- `<!-- class: a b -->` adds classes to the slide's `<section>`, after glide's own `slide layout-* theme-*`. Names are split on spaces. This slide only; later slides do not get them. The print view gets them too. Scripts can read them as `glide.slides[i].classes`.

## Content

- `|||` splits a `two-column` slide into left and right. Headings at the top of the left side span both columns. To keep a heading in the left column, put text before it.
- Markdown links open in a new tab, like Slidev. Links starting with `.`, `/` or `#` (e.g. `[next](#3)`) stay in the tab. To choose yourself, write `<a href="..." target="...">`.
- Raw HTML works, e.g. `<img src="cat.gif" class="center w-60">`. Utility classes: `center`, `w-20` `w-30` `w-40` `w-60` `w-70` `w-80` `w-100`.
- Slides can hold video, iframes, canvases, forms and their own `<script>`. See the [Scripts guide](scripts.md) and [`examples/demo2.md`](../examples/demo2.md).

## Styling outside the slide

The header, section label and counter sit outside the slide, so use `:has()` in your `css`. The rule flips when the new slide is inserted, just before its transition starts. The section label fades in 0.2s by default; set its `transition` to change that.

```css
/* Hide the section label on some slides. */
#glide:has(.slide.no-label) .section-label { opacity: 0; }
/* Or by layout; no directive needed. */
#glide:has(.slide.layout-center) .section-label { opacity: 0; }
/* Print / PDF: each page has its own label. */
.print-page:has(.slide.no-label) .section-label { display: none; }
```

### `--glide-duration`

`--glide-duration` on `#glide` is the duration of the slide transition, for CSS that moves in step with it:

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

## Meta tags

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

## Layouts

`normal` (default), `center`, `two-column`.

## Themes

- Catppuccin: `mocha` (default), `macchiato`, `frappe`, `latte`
- glide v1 colors: `red_white`, `red_black`, `blue_white`, `blue_black`, `yellow_white`, `yellow_black`, `green_white`, `green_black`, `black_white`, `black_red`

## Navigation

- Next: `→` `l` `Space` `PageDown`, or click the right side. Shows the next [step](#steps) first, if any.
- Prev: `←` `h` `PageUp`, or click the left side. Hides the last shown step first, if any.
- `Home` / `End`
- Scroll a slide taller than the screen: `↓` `j` / `↑` `k`, or the mouse wheel. At the top or bottom of the slide, the wheel scrolls the page around it (e.g. a blog with the deck in an iframe)
- `#N` in the URL opens slide N; `#N.S` opens it with S steps shown
- Touch: swipe left / right to go forward / back; tap the right / left side like a click. A vertical swipe scrolls a tall slide. A touch that moves more than 10 px is not a tap.
- `f`: fullscreen (`Esc` exits)
- `?`: show the keys; any key or click closes it
- Click the page counter to open the [seek bar](#seek-bar)
- `⌘P` / `Ctrl+P`: print all slides, one per page (see [Print from the browser](cli.md#print-from-the-browser)). Works even while a text field has focus.
- Clicks on links, form controls, `canvas`, `video`, `audio`, `iframe`, `summary`, `label`, elements with `tabindex`, and anything inside `[data-glide-interactive]` do not turn the page, by click, tap or swipe. Neither does a drag (text selection, slider).
- Keys go to a focused text field, slider or select, and `Space` / `Enter` to a focused button or link. Press `Esc` to give the keys back to the deck. Inside `[data-glide-interactive]`, the deck ignores all keys.

## Seek bar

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
- Deck defaults in the frontmatter: `stepTransition` (default `crossfade`, also as a [params block](transitions.md#transition-params) or a `transitionDefs` name) and `stepDuration` (default `0.3`).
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

Steps show at once, with no animation, without HTML-in-Canvas, on `gpu: false` and parked slides (see [What the GPU stage can show](transitions.md#what-the-gpu-stage-can-show)), with `--no-gpu`, and with reduced motion.

From script: `glide.step` is the number of steps shown on the current slide, `glide.steps` its step count. `glide.on("step", fn)` calls `fn({ slide, from, to, direction })` when a step shows or hides, and the `change` event has `step` too (see [Events](scripts.md#events)).
