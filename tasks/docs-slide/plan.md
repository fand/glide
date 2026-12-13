# Docs slide

Status: planned (2026-12-12).

Write the docs as a glide deck with an HTML template. The deck is its own demo:
slides that explain layouts, themes, steps and transitions use them.

Sources: `README.md` and `docs/template.md`. The docs describe the current
behavior only; check `src/` when the README is unclear. Do not document TODO items.

## Decisions

- Language: English, plain and short, like the README.
- Files (all in `docs/`, so the deck is self-contained):
  - `docs/index.md`: the deck.
  - `docs/page.html`: the template (sidebar, hamburger button, menu script).
  - `docs/docs.css`: deck styles (`css:` in the frontmatter).
  - `docs/wipe.frag`: custom shader for the demo (a shader must be inside the md's folder).
  - Small demo media in `docs/` only if a slide needs it. Keep it light.
- No runtime change. The deck stays full-window, as it is today
  (`#glide` is `position: fixed; inset: 0`, font size uses `vw` / `vh`,
  click zones use `window.innerWidth`).
- `README.md` and `docs/template.md` stay as they are in this task.
  Follow-up once the docs have a public URL: shrink the README to
  Install / Usage / link, and delete `docs/template.md`.

## Template

### Desktop (window ≥ 1100px)

- Menu: `position: fixed`, left, full height, 240px, above the deck (`z-index`).
  No background, no border: its text sits on the slide. It scrolls by itself
  (not the page) when an open section is long.
- The slide content stays in the center of the window: `docs.css` gives every
  layout the same side padding, `max(12.5%, 270px)`, so content is clear of the
  menu text. Transitions still run over the whole window.
- Hide the section label at the bottom left (`.section-label`); the menu shows it.

### Mobile (narrow window)

- A hamburger button, fixed at the top left, opens the menu as a drawer (with a
  background) over the deck. A page link, the backdrop or `Esc` closes it; a
  section row keeps it open.
- Slides use the normal padding, body text at least 16px, rows at least 44px.
- The button has `aria-expanded` and `aria-controls`; the drawer is a `<nav>`.

### Menu: a tree

- Built by a script below `#glide-root` from `glide.slides`, not by hand.
- Top level: one row per section (`<!-- section: NAME -->`), an `<a href="#N">`
  to the section's first slide, with `aria-expanded`, `aria-controls` and a chevron.
- Nested: one link per page (first `h1` / `h2`; no link for hidden slides or
  slides without a heading), the first page too. Smaller and quieter.
- One section open at a time. Entering a section (keys, link, deep link) opens
  it. A click on another section's row goes there; on the current one, it
  only opens / closes it.
- Highlight: the current page (`aria-current="page"`) and, lightly, its section
  row; a closed current section's row carries the highlight.
- Update on `transition` and `change`, once at start, and on the click itself.
- Clicks and keys in the menu must not turn pages: the menu is outside `#glide`
  and has `data-glide-interactive`. After a mouse click, blur the link.
- Print (`?print`, `⌘P`, `glide pdf`): hide the menu and the button.

### Look

- Theme `latte`. The menu takes the theme class of the slide on screen
  (switched halfway through a transition), so its text matches the slide; a
  soft text shadow in `--bg` keeps it readable mid-transition.
- Code on latte uses Catppuccin Latte colors (`docs.css`). Code and tables are
  a bit smaller so one topic fits one slide without scrolling.

## Pages

About 45 slides. One topic per slide. Split long tables (frontmatter keys,
transitions). Do not rely on vertical scroll.

1. Intro
   - Title
   - Features
   - Install, requirements
   - Quick start (3 commands)
2. CLI
   - Commands and options
   - `glide build` (output, assets, `file://`)
   - PDF export (`glide pdf`, `printSize`, `⌘P`, `?print`)
   - Limits of print mode
   - Embed (`?embed`)
3. Markdown
   - Writing slides (`---`, frontmatter example)
   - Frontmatter keys
   - Slide directives
   - `hide` and `section`
   - Layouts (`normal`, `center`, `two-column`; shown live)
   - Themes (shown live)
   - Links, raw HTML, utility classes
   - Meta tags
4. Navigation
   - Keys, click, touch
   - `#N`, `#N.S`, fullscreen, `?`
   - Interactive elements and focus
5. Steps
   - Basics (shown live)
   - `data-step` syntax
   - Defaults and limits
   - Navigation and print
6. Transitions
   - How to set them (deck / slide)
   - Built-in list (4–5 slides; each slide uses one of the transitions it lists)
   - Params and `transitionDefs`
   - Going back (`A | B`)
   - Custom shaders (uses `docs/wipe.frag`)
7. Interactive slides
   - Slide scripts: when they run
   - `currentSlide`, `onUnmount` (small live canvas)
   - Deck scripts (`script:`)
   - GPU stage: live capture
   - Parking and the `gpu:` directive
8. HTML template
   - When to use it
   - Placeholders and page structure
   - Recipes (favicon, analytics, loading screen)
   - Print and PDF
   - `glide build` and imports
   - Errors
9. Library API
   - `run()` and options
   - The deck object
   - `deck.ready`
   - Events table
   - Event order rules
   - Example: `bg-sync.mjs`
   - `registerTransition`

Not in the docs: Development, Changelog, TODO.

## Steps

1. Template first, with a 5-slide stub deck: `docs/page.html`, `docs/docs.css`,
   menu script. Check desktop and mobile in Chrome.
2. Write the slides, section by section.
3. Tooling:
   - `package.json`: `"docs": "node scripts/start.js docs/index.md"`.
   - `scripts/deploy-preview.sh`: also build `docs/index.md` to `/docs/` and link it.
   - `test/docs.test.ts`: `glide build docs/index.md` into a temp dir succeeds
     and writes `index.html` (follow `test/cli.test.ts`).

4. GitHub Pages: see below.
5. After the first deploy works: shrink the README to Install / Usage / link
   to the docs, and delete `docs/template.md` (its content lives in section 8).

## GitHub Pages

Deploy the docs to `https://amagi.dev/glide/`.

- `.github/workflows/pages.yml`:
  - on push to `main`, and `workflow_dispatch`;
  - `pnpm install --frozen-lockfile`, `pnpm build`,
    `node dist/cli.js build -o _site docs/index.md`;
  - `actions/configure-pages`, `actions/upload-pages-artifact` (`_site`),
    `actions/deploy-pages`;
  - permissions `pages: write`, `id-token: write`, `contents: read`;
    `concurrency: pages`, do not cancel a running deploy.
- Repo setting: Pages source = "GitHub Actions" (one-time, by hand or `gh api`).
- `docs/index.md` frontmatter: `meta.url: https://amagi.dev/glide/`,
  `meta.description`, and an OG image if there is a good one.
- The site lives under `/glide/`, so every URL in the deck and the template
  must be relative (`./...`), never root-relative (`/...`).
- Add the docs URL to `package.json` `homepage` and the repo's About link.

## Checks

- After the first deploy: the page at `https://amagi.dev/glide/` loads
  with transitions, no 404s, and `#N` links work.

- `pnpm typecheck`, `pnpm build`, `pnpm test` pass.
- `node dist/cli.js build -o <tmp> docs/index.md` works; the output served over
  http has no console errors and no missing files.
- In Chrome, desktop width: the sidebar shows, slide content is centered in the
  window and never under the sidebar, on every layout used.
- Mobile width (e.g. 390px): the hamburger opens and closes the menu.
- A menu click goes to the right slide, for the first, a middle and the last
  link; the highlight follows keyboard navigation too.
- A click in the menu does not also turn the page.
- No slide needs vertical scroll at 1440x900 and 1280x720.
- `?print` shows no sidebar or button.
- Every code sample and option in the docs matches the README / source.
