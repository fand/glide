# `glide build` follows imports

Status: done (2026-12-19). Checked by building fec2026 and serving the output.

`glide build` copies the scripts a deck names, not the files they import. The
dev server serves the whole folder, so a deck works in `glide slide.md` and
misses files after `glide build`. Today the fix is to list every module under
`script:`.

Use case: fec2026 lists 15 modules under `scripts:`. Only 5 have a default
export; the other 10 are there only so `glide build` copies them.

## Approach: parse, copy, do not rewrite

No bundling and no change to any JS. Files inside the md's folder already keep
their paths in `out/`, so every relative path a script uses (import,
`import.meta.url`, page-relative `fetch`) points at the same place as in the
dev server. glide only has to find the extra files and copy them.

Parse with `es-module-lexer` (what Vite uses: small, no deps, exact import
positions, ignores comments and strings). It goes into `dependencies`: the CLI
is bundled with `--packages=external`. Check the current version on npm; do
not guess it.

## Spec

### Entries

glide parses these and everything they lead to:

- `script:` files (`.mjs` and `.js`; a classic `.js` can still `import()`).
- `<script src>` in the template.
- Inline `<script type="module">` in the template and in the slides. Their
  specifiers resolve against the page, i.e. the md's folder.

### What is followed

In each file:

- Static `import … from "x"`, `import "x"`, `export … from "x"`.
- `import("x")` with a string literal.
- `new URL("x", import.meta.url)` with a string literal (or a template
  literal with no `${}`). The file is copied whatever its type (png, json,
  wasm). It is parsed in turn only if it is `.js` / `.mjs` (a worker).

`x` is followed only if it starts with `./`, `../` or `/` (`/` is the md's
folder, like the dev server). Strip `?query` and `#hash` for the file path.
Skipped silently: bare names (`three`), URLs (`https:`, `data:`), and
`import(variable)`.

Relative specifiers resolve against the file that contains them; for inline
scripts, against the md's folder.

### Copying

- A file inside the md's folder is copied to the same relative path in
  `out/`, like `script:` files today. Each file once; cycles are fine.
- A file outside the md's folder is not copied: the import would need a
  rewrite. Warn with the importing file and the specifier.
- A missing file: warn with the importing file and the specifier, like a
  missing `script:` file today.
- A file that does not parse: warn and copy it anyway without following it.

### Not changed

- `<script src>` in a slide is still copied to `assets/` (flattened). If such a
  file has relative imports, warn: they will not resolve from `assets/`. Point
  to `script:` in the warning.
- A `script:` file outside the md's folder still goes to `assets/`; the same
  warning applies to its relative imports.
- Page-relative `fetch("./x")`, CSS `url()` in stylesheets, and the import
  map's local targets are still not followed. A `copy:` frontmatter key for
  those is a separate task.
- The dev server and the runtime do not change.

## Steps

### glide

1. `src/cli/imports.ts`: a pure function `findImports(code: string): string[]`
   (local specifiers from imports and `new URL(…, import.meta.url)`), and
   `collectImports(entries, baseDir)` that walks the graph from files and
   inline code and returns the files to copy plus warnings. Keep fs access
   in one place so the walk can be tested with a temp folder.
2. `src/cli/build.ts`: call it with the entries above; copy with the same
   keep-path rule as `copyKeepingPath`; print the warnings; add the count to
   the final log line. Add `es-module-lexer` to `dependencies`.
3. Tests:
   - unit: `findImports` (static, re-export, side-effect import, dynamic with
     literal, dynamic with variable skipped, bare and URL skipped, imports in
     comments and strings skipped, `new URL` with `'`, `"` and a plain
     template literal, query and hash).
   - `test/cli.test.ts` build test (the existing pattern: temp folder, spawn
     the CLI): a `script:` entry that imports `./lib/a.mjs`, which imports
     `../shared/b.mjs` (and `b` imports `a`: a cycle), `import("./c.mjs")`,
     `new URL("./data.json", import.meta.url)`, `import "three"`, an https
     import; a template with an inline module importing `./t.mjs`; a slide
     inline module importing `./s.mjs`; a file outside the md's folder
     imported (warned, not copied); a slide `<script src>` with a relative
     import (warned). Assert the files in `out/` and the warnings in stderr.
4. Docs: README "Deck scripts" (the `glide build` bullet), `docs/template.md`
   "glide build" and "Files a script imports" (rewrite: what is followed now,
   what is not, the outside-folder rule), CHANGELOG.

### fec2026 (second PR)

- `slide.md`: `scripts:` keeps the 5 files with a default export, in today's
  order: `loader`, `section-backgrounds`, `title-glass`, `vfx-logo`,
  `ending`. The other 10 are imported by these. Their top levels have no side
  effects (`styles/section-backgrounds/README.md` says so), so the run order
  of the deck scripts does not change.
- `styles/section-backgrounds/README.md`: drop the note that every module must
  be listed under `scripts:`.
- `styles/a1-docs.css`: drop `body #stage { height: 100dvh; }`; glide's
  `slide.css` sets it now.
- Check: `glide build -o <tmp>` gives the same file list as today's build;
  serve the output over http and open it (title, logo, chapter backgrounds,
  ending).
