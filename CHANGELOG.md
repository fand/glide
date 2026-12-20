# Changelog

## 0.1.0 (Unreleased)

glide v2 is a rewrite as a plain web app.

- Runs in the browser: one Markdown file in, a slideshow out. `run(md, opts)` for use as a library.
- CLI: `glide slide.md` serves the deck with live reload; `glide build -o out slide.md` writes static HTML (`index.html`, `glide.js`, `assets/`).
- GPU transitions on [VFX-JS](https://github.com/fand/vfx-js) `addTransition` with HTML-in-Canvas, using presets from `@vfx-js/transitions`: `crossfade`, `swipe`, `zoom`, `zoom_blur`, `crosszoom`, `glitch_slide`, `glitch`, `datamosh`, `pixelsort`, `distort_fade`, `jpeg_glitch`, `lens_distortion`, `pixel_scan`, `pixel_stretch`, `slit_scan`, `tile`, `none`, plus glide's own `fade` (fade out, then in) and `zoom_in`. Moving back plays the transition in reverse.
- Transition params by name: a `transition:` block with `type`, `duration`, `ease` and params. `transitionDefs:` names blocks for reuse and lists custom GLSL shader files.
- Interactive slides: slide `<script>`s run on mount, with `glide.mount(selector, fn)` to set up elements and clean up when the slide leaves. Video, iframes, canvases (2D, WebGL, p5.js, three.js), forms and Web Components work; content the GPU stage cannot capture is shown as plain DOM.
- PDF export: `glide pdf slide.md` prints one page per slide with headless Chrome. `?print` in the URL shows the same print view in the browser. Page size from the `printSize` frontmatter (default `1280x720`).
- Meta tags: the `meta:` frontmatter block (`description`, `image`, `url`) adds description, canonical link, Open Graph and Twitter card tags.
- HTML template: `template: ./page.html` puts the deck into your own page (`<meta name="glide">` for glide's head, `<div id="glide-root"></div>` for the deck) in `glide`, `glide build` and `glide pdf`.
- `glide.ready`: a promise (plus `#glide[data-ready]` and `<html data-glide-ready>`) for when the first screen is complete: css, fonts, the first slide's media, deck scripts (async ones included) and the GPU stage. `glide pdf` waits for it, so it now waits for async deck scripts. `glide.waitFor(promise)` holds it for a script's own work, e.g. an effect drawn inside `glide.mount`.
- Deck events: `glide.on(name, fn)` with `transition` (the animation starts, with its duration and ease), `change` (the new slide is the only one shown) and `step`. `glide.currentSlide` is the `<section>` on screen.
- `<!-- class: a b -->` adds classes to a slide's `<section>` (live and print), so the deck's CSS can style one slide, or the overlay with `#glide:has(.slide.a)`.
- `--glide-duration` on `#glide`: the duration of the transition about to play, set right before the new slide is inserted (`0s` for a cut), and back to `0s` at `change`. CSS outside the slide can fade in step with the transition, with no script.
- `glide build` follows relative imports (`import`, `import()`, `new URL(…, import.meta.url)`) from deck scripts, template scripts and inline module scripts, and copies the files inside the md's folder to the same paths. List only the scripts that run under `script:`.
- `glide.mount(selector, fn)`: set up matching elements each time a slide mounts (the slide on screen included) and clean up when it unmounts.
- Embed mode: `?embed` shows a control bar (prev / next, counter, fullscreen, open in a new tab) for decks in an iframe, and starts the GPU stage on the first hover or input.
- Seek bar: click the page counter to show a slider that jumps between slides (a cut, hidden slides skipped). Style it with `--seek-*` custom properties or plain `.seek-bar` rules; `seekBar: false` turns it off.
- Themes (Catppuccin and the v1 color pairs), layouts (`normal`, `center`, `two-column`), header items, page counter, keyboard / click / touch navigation, fullscreen (`f`), key help (`?`).
- Requirements: Node.js 20+ for the CLI. GPU transitions need Chrome 157+ (HTML-in-Canvas); other browsers use a slower fallback, and `--no-gpu` turns transitions off.

### Breaking

- The v1 Electron app (macOS only) is removed.
- One Markdown file per deck, slides split on `---`, instead of one file per page.
- Per-page frontmatter `transition` / `theme` / `duration` is now per-slide directives: `<!-- transition: swipe -->`, `<!-- theme: red_white -->`, `<!-- duration: 1 -->`.
