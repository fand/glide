# HTML template

Status: done (2026-12-12). Front-matter meta landed earlier as the `meta:` block; `favicon` is left to the template.

Let users supply their own HTML page for `serve` / `build` / `pdf`.
Use cases: meta tags (OGP, favicon, fonts, analytics), deck-wide scripts
(fec2026 bg-noise), and later a page where the deck sits in one column.

## Survey (2026-11-26)

- Marp CLI: `--template` picks only built-ins (`bespoke`, `bare`). No custom HTML.
  Meta from front-matter: `title` `description` `author` `keywords` `url` `image`.
- Slidev (v53.1): root `index.html` is merged. Its head goes at the end of head,
  its body after the app entry script. No placeholders. Headmatter has `htmlAttrs`
  and `seoMeta` (og / twitter tags). `global-top.vue` / `global-bottom.vue`, `setup/main.ts`.
- reveal-md: `--template` replaces the whole page; `--scripts` / `--css`.
  Archived 2026-09-21.
- Quarto revealjs: `include-in-header` / `include-before-body` / `include-after-body`
  (file or inline `text:`), `template`, `template-partials` (title / toc slide only).

## Spec

Front-matter: `template: ./page.html` (relative to the md).

The template is a full HTML page with two placeholders. Both are required.

- `<meta name="glide">` in `<head>`: replaced by glide's head
  (viewport, `<title>`, base style, meta from front-matter).
  - Skip `<title>` if the template has one.
- `<div id="glide-root"></div>` in `<body>`: the deck mounts here (`run({ root })`).
  glide's scripts (md, `glide.js`, `Glide.run`, live reload) go right after it,
  so template scripts after the div run once `#glide` exists.
- Missing placeholder: `serve` / `build` / `pdf` fail with an error naming it.
- `<html lang>`: template value wins; if absent, use front-matter `lang`.
- `build`: copy local files the template loads (`src` / `href`), same rules as media.
- Template scripts also run in print mode (`?print`). A script can check
  `html.glide-print` to skip.

Example:

```html
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8">
    <meta name="glide">
    <link rel="icon" href="./favicon.png">
  </head>
  <body>
    <div id="glide-root"></div>
    <script src="./styles/bg-noise.js"></script>
  </body>
</html>
```

## Front-matter meta (required)

OGP and favicon must work without a template. Key names follow Marp
(`description` `url` `image`) and Slidev (`favicon`).

```yaml
title: FEC 2026
description: Talk at FEC 2026
url: https://example.com/fec2026/
image: ./ogp.png
favicon: ./favicon.png
```

Output in glide's head (also with a template, at `<meta name="glide">`):

- `<meta name="description">`, `og:title`, `og:description`, `og:url`, `og:image`, `og:type=website`
- `twitter:card` = `summary_large_image` when `image` is set
- `<link rel="icon">` for `favicon`
- `<link rel="canonical">` for `url`

Rules:

- `image`: OGP needs an absolute URL. A relative path is resolved against `url`.
  Relative `image` without `url`: warn and skip `og:image`.
- `build` copies local `image` / `favicon` like `css:`.
- Skip a generated tag if the template already has the same one
  (same `name` / `property`, or `rel="icon"`).
- Runtime-only `run()` does not add these; crawlers do not run JS.

## Out of scope (later)

- Deck in a non-fullscreen container (multi-column page). Runtime is fullscreen-only now:
  `position: fixed` / `100vh` in `slide.css`, `window.innerWidth` click zones and
  window-wide keys in `deck.ts`.

## Checklist

- [x] `template` key in frontmatter
- [x] Template merge in `src/cli/template.ts` (placeholder check, lang, title)
- [x] `serve` / `build` / `pdf` read the template; `serve` reloads when it changes
- [x] `build` copies template assets
- [x] Tests: merge, missing placeholder error, build copy
- [x] README
- [x] Meta keys: `description` `url` `image` (as the `meta:` block); `favicon` left to the template
- [x] `build` copies `image`
- [x] Tests: meta output, relative image + url, skip duplicates
- [ ] Try with fec2026 (bg-noise via template)
