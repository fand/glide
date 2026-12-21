# HTML template guide

By default, `glide` writes its own minimal HTML page around your deck. With `template:`, you write that page yourself and glide puts the deck into it. This guide shows when to use it, how the page is put together, and recipes for common needs.

A runnable example is in [`examples/template.md`](../examples/template.md) and [`examples/template.html`](../examples/template.html):

```sh
glide examples/template.md
```

## When to use it

Use a template when you need something in the page that the markdown can't express:

- Tags in `<head>` that glide does not write: favicon, web fonts, `theme-color`, `rel="author"`, analytics.
- Markup or scripts that must run **before** the deck starts, e.g. a loading screen that covers the page from the first paint.
- Scripts that run once **after** the deck exists, without a separate file.

You do not need a template for:

| You want | Use instead |
| --- | --- |
| A description, OG image, canonical URL | the [`meta:` block](markdown.md#meta-tags) |
| An extra stylesheet | `css:` |
| Deck-wide scripts that get the glide object, also in print mode | [`script:`](scripts.md#deck-scripts) |
| A script for one slide | a `<script>` in that slide |

`script:` files run after the deck is built and get the deck as an argument; a template is the only way to run something *before* that, or to change the `<head>`.

## Quick start

1. Put an HTML file next to your markdown, with two placeholders:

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

2. Name it in the frontmatter:

   ```yaml
   ---
   title: My talk
   template: ./page.html
   ---
   ```

3. Run `glide slide.md` as usual. `glide build` and `glide pdf` use the template too.

## How the page is put together

glide replaces the two placeholders and leaves everything else as you wrote it:

```html
<!doctype html>
<html lang="en">                      <!-- yours; glide adds lang="..." only if missing -->
  <head>
    <meta charset="utf-8" />          <!-- ┐                                     -->
    <meta name="viewport" ... />      <!-- │ <meta name="glide"> becomes these.  -->
    <title>My talk</title>            <!-- │ Tags you already have are left out. -->
    <meta property="og:..." ... />    <!-- │                                     -->
    <style>html, body { ... }</style> <!-- ┘                                     -->
    <link rel="icon" href="./favicon.png">
  </head>
  <body>
    <!-- 1. Your markup and scripts here run before the deck exists. -->

    <div id="glide-root"></div>       <!-- 2. The deck mounts here (#glide inside it). -->
    <script type="text/markdown" id="glide-md">...</script>
    <script src="./glide.js"></script>
    <script>window.glide = Glide.run(...)</script>

    <!-- 3. Your scripts here run once window.glide is set. -->
  </body>
</html>
```

### Head

`<meta name="glide">` is replaced by charset, viewport, `<title>`, the [meta tags](markdown.md#meta-tags) and a base style. glide skips a tag if your page already has the same one anywhere before `#glide-root`:

- `<meta charset>`
- `<meta name="viewport">`
- `<title>`
- a `<meta>` with the same `name` or `property` (e.g. your own `og:image`)
- `<link rel="canonical">`

So to override glide's `<title>` or viewport, just write your own. Put `<meta name="glide">` first in `<head>` if you want glide's charset to come early, as browsers expect.

### Body

The deck (`#glide`) is created inside `<div id="glide-root"></div>`. It is `position: fixed` and fills the window, so other markup in the body sits behind or above it depending on stacking: give overlays a `position: fixed` and a `z-index`.

- **Above `#glide-root`**: the deck does not exist yet. Good for a loading screen or anything that must show on the first paint.
- **Below `#glide-root`**: `window.glide` is the [glide object](scripts.md#the-glide-object) (`glide.current`, `glide.el`, `glide.next()`, `glide.on("change", ...)`, ...).

## Recipes

### Favicon, fonts, theme color

```html
<head>
  <meta name="glide">
  <link rel="icon" href="./favicon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter&display=swap">
  <meta name="theme-color" content="#1e1e2e">
</head>
```

Use the font in your `css:` file. `glide build` copies `favicon.png`; remote URLs are left alone.

### Analytics

```html
<head>
  <meta name="glide">
  <script defer data-domain="example.com" src="https://plausible.io/js/script.js"></script>
</head>
```

To track slide views, call `glide.on("change", ...)` in a script below `#glide-root`.

### Loading screen

A cover above `#glide-root` shows from the first paint and hides the deck until [`glide.ready`](scripts.md#ready) resolves: styles, fonts, the first slide's media, the deck scripts, the GPU stage and the promises given to `glide.waitFor`.

```html
<body>
  <div id="loading" role="status">Loading...</div>
  <style>
    #loading { position: fixed; inset: 0; z-index: 10; display: grid; place-items: center; background: #000; color: #aaa; }
    #loading.done { opacity: 0; pointer-events: none; transition: opacity 0.4s; }
    html.glide-print #loading, #loading[hidden] { display: none; }
    @media print { #loading { display: none; } }
  </style>
  <div id="glide-root"></div>
  <script>
    const loading = document.getElementById("loading");
    if (glide.print) loading.hidden = true;
    else glide.ready.then(() => loading.classList.add("done"));
  </script>
</body>
```

Keep the cover out of print and PDF: see [Print and PDF](#print-and-pdf).

If a deck script needs to finish before the cover goes away (e.g. WebGL warm-up), make its default export `async`: `glide.ready` waits for it. For work that starts later (e.g. inside `glide.mount`), call [`glide.waitFor(promise)`](scripts.md#glidewaitforpromise).

### Run code once the deck exists

```html
<div id="glide-root"></div>
<script>
  const base = document.title;
  if (!glide.print) {
    glide.on("change", ({ to }) => {
      document.title = `${base} (${to + 1}/${glide.slides.length})`;
    });
  }
</script>
```

For anything larger, or that needs cleanup on `glide.destroy()`, prefer a [`script:`](scripts.md#deck-scripts) module.

## Print and PDF

Template scripts and markup are on the page in every mode, including `?print`, `⌘P` / `Ctrl+P` and `glide pdf`. Covers and overlays must step aside there:

- `?print` and `glide pdf`: check `new URLSearchParams(location.search).has("print")`, or `glide.print` below `#glide-root`.
- `⌘P` in a live deck: glide adds the class `glide-print` to `<html>` while the print view is up. Hide overlays with `html.glide-print #my-overlay { display: none; }` and `@media print`.

`glide pdf` prints once the deck is [ready](scripts.md#ready) (`<html data-glide-ready="1">`). If something must be drawn before printing, do it in a deck script whose default export returns a promise; `glide pdf` waits for it. Template scripts are not waited for.

## glide build

`glide build` writes the merged page as `index.html`. The template file itself is not copied.

Local files the template loads are copied like `css:` and `script:` files:

- `src` / `href` / `poster` / `data` of `img`, `video`, `audio`, `source`, `track`, `script`, `iframe`, `embed`, `object`, `link`.
- A file inside the md's folder keeps its path (`./js/app.js` → `out/js/app.js`), so relative imports between your files keep working. A file outside it goes to `assets/` and the URL is rewritten.
- `<a href>` is a link, not a file the page loads, so it is not copied.
- Files that scripts import are copied too. See [Files a script imports](#files-a-script-imports).
- Other URLs inside inline `<style>` or `<script>` and CSS `url()` in an external stylesheet are not followed. Reference those files from the template or the markdown, or keep them next to the md by hand.

### Files a script imports

`glide build` reads these scripts and copies the local files they import:

- `script:` files in the frontmatter.
- `<script src>` in the template.
- Inline `<script type="module">` in the template and in the slides. Their imports resolve against the page, i.e. the md's folder.

In each script it follows:

- `import … from "./x.mjs"`, `import "./x.mjs"` and `export … from "./x.mjs"`.
- `import("./x.mjs")` with a string literal.
- `new URL("./x.png", import.meta.url)` with a string literal. The file is copied whatever its type (image, JSON, wasm). It is read for more imports only if it is `.js` / `.mjs`, e.g. a worker.

Imported files are read in turn, so the whole tree is copied. A path must start with `./`, `../` or `/` (`/` is the md's folder, like in the dev server). `?query` and `#hash` are ignored for the file path. These are skipped:

- Bare names (`three`) and URLs (`https:`, `data:`, `//cdn…`).
- `import(name)` with a variable, or a template literal with `${}`.

A file inside the md's folder keeps its path in `out/`, so the import works with no change. Other cases print a warning:

- A file outside the md's folder is not copied: the import would need a rewrite. Move the file into the md's folder.
- A missing file.
- A script glide cannot parse is copied, but its imports are not followed.
- A file that goes to `assets/` (a `<script src>` in a slide, or a script outside the md's folder) cannot use relative imports: they would not resolve from `assets/`. Move it into the md's folder and list it under `script:`.

Still not followed: page-relative `fetch("./x")`, CSS `url()` in stylesheets, and local targets of an import map. Reference those files from the markdown or the template, or keep them next to the md by hand.

To ship one file instead, bundle before `glide build` and name the bundle, e.g. `esbuild main.mjs --bundle --format=esm --outfile=deck.mjs`.

An import map in the template gives a URL import a short name:

```html
<head>
  <script type="importmap">
    { "imports": { "three": "https://esm.sh/three" } }
  </script>
  <meta name="glide">
</head>
```

Put the import map in `<head>`, so it comes before any module. glide does not read it: a local file it points to is not copied.

## Paths

URLs in the template resolve against the **page**, which is the md's folder, not the template's folder. If the template is `templates/page.html` and the favicon is next to the md, write `./favicon.png`, not `../favicon.png`.

Keeping the template next to the md avoids the confusion.

## Rules and errors

| Message | Fix |
| --- | --- |
| `template: missing placeholder <meta name="glide">` | Add `<meta name="glide">` in `<head>`. A placeholder inside an HTML comment does not count. |
| `template: missing placeholder <div id="glide-root"></div>` | Add an empty `<div id="glide-root"></div>` in `<body>`. It must be empty, with `id` as its only attribute. |
| `template: placeholder ... appears 2 times; keep one` | Each placeholder must appear once. |
| `template: <meta name="glide"> must come before <div id="glide-root"></div>` | Move the meta into `<head>`. |
| `template: cannot read '...'` | Check the `template:` path; it is relative to the md. |
| `template: must be a local file` | URLs are not supported; download the file. |

`glide build` and `glide pdf` stop with the error. `glide` (the dev server) keeps running, shows the error in the page, and reloads when you fix the file. It also reloads when you edit the template, including a template outside the md's folder.

## The library

`run(md, opts)` from the npm package does not read `template:`. You own the page there already: pass the element to mount into with `run(md, { root })`.

## Migrating from a patched CLI

If you patched glide's built `dist/cli.js` to inject HTML (as fec2026 did with `scripts/prepare-glide.mjs`), move the injected HTML into a template:

1. Create `template.html` with `<meta name="glide">` and `<div id="glide-root"></div>`.
2. Put what you injected after `<head>` / before `</head>` into the head, and what you injected after `<body>` above `#glide-root`.
3. Add `template: ./template.html` to the frontmatter.
4. Remove the patch step from your build and CI.

Any "only for this deck" condition in the patch is no longer needed: the template belongs to one deck.
