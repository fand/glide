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

`slide.md`:

```md
---
title: My talk
theme: mocha
transition: swipe
---

# First slide

---
<!-- transition: zoom_in -->
<!-- layout: center -->

# Second slide
```

## Docs

**[amagi.dev/glide](https://amagi.dev/glide/)**: an overview, as a glide deck. It also has the API reference.

Guides:

- [CLI](docs/cli.md): options, build, PDF export, print, embed in a page
- [Markdown](docs/markdown.md): frontmatter, slide directives, meta tags, layouts, themes, navigation, seek bar, steps
- [Transitions](docs/transitions.md): built-in transitions, params, going back, custom shaders, what the GPU stage can show
- [Scripts](docs/scripts.md): slide scripts, deck scripts, the glide object, ready, events, using glide as a library
- [HTML template](docs/template.md): put the deck into your own HTML page

Examples: [`examples/`](examples/)

## Development

```
$ pnpm install
$ pnpm start [file.md]  # build, then serve with the CLI (default: examples/demo.md)
$ pnpm dev            # Vite dev server on src/runtime (no CLI)
$ pnpm docs           # serve the docs deck
$ pnpm build
$ pnpm test
```

## Changelog

See [CHANGELOG.md](CHANGELOG.md). Release steps: [RELEASING.md](RELEASING.md).

## LICENSE

MIT
