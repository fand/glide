# Transitions guide

Transitions run in WebGL on [VFX-JS](https://github.com/fand/vfx-js) with HTML-in-Canvas.
HTML-in-Canvas needs Chrome 157+.
Other browsers use a slower fallback (dom-to-canvas), where animated GIFs and videos do not move.

Set them per deck (frontmatter) or per slide (directive). A slide's transition plays when you move to it; moving back plays it in reverse.

```md
---
transition: swipe
duration: 0.5
---

# First slide

---
<!-- transition: swipe left -->
<!-- duration: 1 -->

# Second slide
```

## Built-in transitions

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

## Transition params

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

## Going back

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

## Custom transitions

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

[`examples/wipe.frag`](../examples/wipe.frag):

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

## What the GPU stage can show

Transitions work on a capture of the slide. glide re-captures every frame while the slide has `video`, `canvas`, `iframe`, a GIF, SMIL, a running CSS animation, or right after user input. Each capture costs one full-screen texture upload per frame. Set `<!-- live: false -->` to stop that, or `<!-- live -->` to force it.

Some content cannot be shown live in the GPU stage. glide then **parks** the slide: it takes part in transitions like any other slide, and while idle it is moved out of the stage into a plain-DOM layer above it, where it plays and takes input normally. Before the next transition it moves back, one capture lands, and the transition starts from it; a still copy of the slide covers the screen for those few frames. The move keeps the element itself (`moveBefore()`), so iframes do not reload, and video, typed text and scroll positions carry over. Parked slides are not re-captured while idle.

- cross-origin iframes (YouTube, ...): captured blank, so they show black during the transition;
- without HTML-in-Canvas (the fallback): also video, canvases, iframes, GIFs, SMIL, scripts and interactive content, since dom-to-canvas cannot draw them or loses their state (typed text, scroll position). Their transitions use the dom-to-canvas capture, so those parts may look blank mid-transition;
- if the browser does not send clicks into HTML-in-Canvas (older Chrome builds): slides with form controls, iframes, audio, `<canvas>`, `<script>`, `[onclick]` or `[data-glide-interactive]`. Canvases and scripts are included because glide can't tell which ones listen for the pointer.

Canvases (2D, WebGL, p5.js, three.js) stay in the GPU stage. Chrome draws a nested canvas at the wrong size or clips it; vfx-js detects that and redraws each canvas over the capture at its layout size. Elements stacked above a canvas are hidden by that redraw.

Override per slide: `<!-- gpu: false -->` keeps the slide in the plain-DOM layer the whole time (transitions into and out of it are cuts); `<!-- gpu: true -->` keeps it in the GPU stage even while idle.
