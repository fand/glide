# `<!-- class: a b c -->`

Status: plan (2026-12-19).

Let the markdown add classes to a slide's `<section>`, so a deck's CSS can
style single slides, and style things outside the slide (the footer label, a
frame) by what slide is on screen.

Use case: fec2026 hides the section label on section title slides with a deck
script (`section-label.mjs`). glide will not own that rule. With a class on
the slide and `:has()`, the deck's CSS can do it alone.

## Spec

```md
---
<!-- class: no-label wide -->

### Ⅰ. Frontend
```

```html
<section class="slide layout-center theme-mocha no-label wide" data-index="1">
```

- `<!-- class: a b c -->` at the top of a slide, with the other directives.
  Names are split on whitespace and added after glide's own classes.
- Per slide only. It is not inherited by later slides and there is no
  frontmatter key.
- Written twice on one slide: the last one wins, like every directive.
- The print view (`?print`, `glide pdf`, ⌘P) gets the same classes: it builds
  its sections with the same function.
- glide does not check the names. `slide`, `layout-*` and `theme-*` are
  glide's; a deck that reuses them gets what it asks for.
- `slide.classes: string[]` on the parsed slide (empty if unset), for scripts.
  `class` no longer lands in `slide.data`.

### Styling outside the slide

The footer and header live in `#overlay`, not in the slide. Use `:has()`:

```css
/* Hide the section label on some slides. */
#glide:has(.slide.no-label) .section-label { opacity: 0; }
/* Or by layout; no directive needed. */
#glide:has(.slide.layout-center) .section-label { opacity: 0; }
/* Print: each page has its own overlay. */
.print-page:has(.slide.no-label) .section-label { display: none; }
```

The new slide is in the DOM when its transition starts, so the rule flips at
the start of the transition. The fade is whatever the CSS says
(`transition: opacity 0.3s`); glide does not pass the transition's duration.

## To check first (step 1)

glide sometimes shows a still copy of a slide (`[data-glide-clone]`) in
`#stage-dom`, next to the real one, while a parked slide moves back into the
GPU stage. The copy has the slide's classes. Find out, in `stage.ts`, how long
the copy stays and of which slide it is:

- If it is only ever a copy of the slide that is also mounted, or it is gone
  before the next slide mounts: the plain `:has(.slide.x)` recipe is right.
- If a copy of the old slide can stay while the new slide is mounted: the
  recipe would flip late. Then either remove the copy's classes that came from
  `class:` (not `layout-*` / `theme-*`, the copy needs those to look right),
  or document `:not([data-glide-clone])`. Prefer whichever keeps the documented
  recipe free of glide internals; say which and why.

## Steps

### glide

1. The check above; write the answer into this file.
2. `parse.ts`: `classes: string[]` on `Slide`; the `class` directive.
3. `deck.ts`: `buildSection` adds them with `classList.add` (a bad token must
   not throw away the slide: skip it and warn once).
4. Tests: `test/parse.test.ts` (one name, several, extra spaces, none, written
   twice, not in `data`); e2e in an existing small deck: the mounted section
   has the class, and a `:has()` rule in the deck's inline `<style>` takes
   effect on `#overlay .section-label` on that slide and not on the next.
5. Docs: README "Markdown" (directive list, plus a short "Styling outside the
   slide" note with the recipe above), `docs/index.md` if it lists directives,
   CHANGELOG.

### fec2026 (second PR, merge right after)

- `a1-docs.css`: replace the `data-section-label-hidden` rules with
  `#glide:has(.slide.layout-center) .section-label { opacity: 0; }` and a
  fixed fade. Today's rule is "hidden on `layout: center`", so no `class:`
  directive is needed in `slide.md`.
- Delete `section-label.mjs` and its `scripts:` entry.
- Behavior change to accept: the fade no longer follows the transition's
  duration (out in the first half, in in the second half). It becomes one
  fixed time. Check the long ones in the browser: slide 1 → 2 (`title_lens`,
  2.5 s) and the chapter entries.

## Not in this task

- A CSS variable or attribute for the transition's duration.
- A frontmatter `class:` for every slide (the deck's CSS can target `.slide`).
