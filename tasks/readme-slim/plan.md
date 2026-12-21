# Slim README

Status: in progress (2026-12-21).

The README holds most of the detailed docs. Move them to `docs/*.md` and keep
the README as an entry point.

## Decisions

- The docs site (`docs/index.md`) stays a short overview. Detailed reference
  lives in `docs/*.md`, read on GitHub.
- New files:
  - `docs/cli.md`: CLI options, build output, PDF export, browser print, embed.
  - `docs/markdown.md`: frontmatter, slide directives, styling outside the
    slide, meta tags, layouts, themes, navigation, seek bar, steps.
  - `docs/transitions.md`: transition list, params, going back, custom
    shaders, what the GPU stage can show.
- `docs/scripts.md`: add "As a library" and "Ready".
- `docs/template.md`: keep it (the old docs-slide plan said delete it, but the
  site's template slide links to it for detail).
- README: banner, tagline, install, usage, links to the docs, development,
  changelog, license.
- Site links point to `https://github.com/fand/glide/blob/main/docs/...`.
  `docs/*.md` link each other with relative paths.
- Site: add the seek bar to the Navigation slide.
- `tasks/*/plan.md` are history; leave their README mentions.

## Check

- No `README.md#` or `github.com/fand/glide#` links left.
- Every section and bullet of the old README is in some file.
- `pnpm test` passes.
