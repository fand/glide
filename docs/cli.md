# CLI guide

```
$ glide slide.md                 # dev server with live reload (opens the browser)
$ glide build -o out slide.md    # static HTML in ./out
$ glide pdf slide.md             # PDF in ./slide.pdf (needs Chrome)
```

Requirements:

- Node.js 20+ for the CLI.
- Browser: GPU transitions need Chrome 157+ (HTML-in-Canvas). Other browsers use a slower fallback; `--no-gpu` turns transitions off.

## Options

- `-p, --port <n>`: dev server port (default `3000`)
- `--host`: listen on all interfaces
- `--no-open`: do not open the browser
- `--no-gpu`: turn off WebGL transitions
- `-t, --theme <name>`: theme (beats the frontmatter)
- `-o, --out <path>`: build output dir (default `./out`), or the PDF file for `glide pdf` (default `./<name>.pdf`)
- `--chrome <path>`: Chrome binary for `glide pdf`
- `--export <dir>`: same as `glide build -o <dir>`

## Build

The build output is self-contained (`index.html`, `glide.js`, `assets/`). It copies local files that the slides load (`img`, `video`, `audio`, `source`, `track`, `script`, `iframe`, `link`, `embed`, `object`, markdown images) into `assets/`. A copied HTML page (iframe) keeps its own relative links, so those files must be referenced from the markdown too or kept next to it by hand.

It opens from `file://`, but without transitions (browsers treat each local file as cross-origin, so the canvas capture drops images). Serve the folder over http to get transitions.

For the files that templates and scripts load, see [glide build](template.md#glide-build) and [Files a script imports](template.md#files-a-script-imports).

## PDF export

`glide pdf slide.md` prints every slide as one page with headless Chrome (or Chromium / Edge). It looks for Chrome at `--chrome <path>`, then `CHROME_PATH`, then the usual install paths.

It prints once the deck is [ready](scripts.md#ready): fonts, images and video frames of every slide, and the deck scripts, including async ones. After 30s it prints anyway, with a warning.

The page size comes from the `printSize` frontmatter (alias `print_size`), in px. Default `1280x720`.

```yaml
---
printSize: 960x540
---
```

## Print from the browser

Press `⌘P` / `Ctrl+P` in the deck. glide swaps in the print view (every slide as a page), waits for images and fonts, then opens the Print dialog. The deck comes back on the same slide afterwards. File > Print in the menu also works, but images that have not loaded yet may be missing; use the key or `?print` instead.

You can also open the deck with `?print` in the URL (e.g. `http://localhost:3000/?print`). That view stacks all slides as pages.

Limits of print mode:

- Slide `<script>`s do not run, so canvases drawn by scripts are blank.
- Videos show their poster or first frame.
- No transitions.
- All [steps](markdown.md#steps) show.
- A slide taller than the page is scaled down to fit.

## Embed in a page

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
