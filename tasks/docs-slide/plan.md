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

### Desktop (wide window, e.g. `min-width: 900px`)

- Sidebar: `position: fixed`, left, full height, about 260px, above the deck (`z-index`).
  It scrolls by itself when the menu is long.
- The slide content stays in the center of the window: `docs.css` gives the
  slides the same side padding left and right, at least the sidebar width
  (e.g. `padding-inline: max(12.5%, 300px)`), for every layout. The sidebar
  covers only the empty left margin. Transitions still run over the whole window.
- Move or hide what the sidebar would cover: the section label at the bottom
  left (`.section-label`). The sidebar already shows the section, so hide it.

### Mobile (narrow window)

- No sidebar. A hamburger button, fixed at the top left, opens the menu as a
  drawer over the deck. A click on a link, on the backdrop, or `Esc` closes it.
- Slides use the normal padding.
- The button has `aria-expanded` and `aria-controls`; the drawer is a `<nav>`.

### Menu

- Built by a script below `#glide-root` from the deck, not written by hand:
  - group title = the slide's `data-section` (`<!-- section: NAME -->`),
  - link text = the slide's first heading (`h1` / `h2`),
  - a slide with no heading, or with `<!-- hide -->`, gets no link.
  Check in `src/runtime/deck.ts` what the deck exposes (`glide.slides`, ...)
  and read from that.
- Click: `glide.goto(i)`. Links are real `<a href="#N">`, so open-in-new-tab
  and copy-link work; the click handler calls `preventDefault()` and `goto`.
- Current slide: highlight its link (`aria-current="page"`) and scroll it into
  view in the sidebar. Update on `glide.on("change")`, and once at start.
  Also update on the click itself, so the highlight does not wait for the
  transition to end.
- Clicks and keys in the menu must not turn pages. The menu lives outside
  `#glide`; check that the deck's click / key handlers ignore it, and add
  `data-glide-interactive` if they do not.
- Print (`?print`, `⌘P`, `glide pdf`): hide the sidebar and the button
  (`html.glide-print`, `@media print`, `glide.print`). Use the normal padding there.

### Look

- Theme `mocha`. Sidebar uses the same Catppuccin colors, slightly darker than
  the slide, small text, clear hover / current states.
- The docs have long code blocks and tables: in `docs.css`, make code and
  tables a bit smaller so one topic fits one slide without scrolling.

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

Deploy the docs to `https://fand.github.io/glide/`.

- `.github/workflows/pages.yml`:
  - on push to `main`, and `workflow_dispatch`;
  - `pnpm install --frozen-lockfile`, `pnpm build`,
    `node dist/cli.js build -o _site docs/index.md`;
  - `actions/configure-pages`, `actions/upload-pages-artifact` (`_site`),
    `actions/deploy-pages`;
  - permissions `pages: write`, `id-token: write`, `contents: read`;
    `concurrency: pages`, do not cancel a running deploy.
- Repo setting: Pages source = "GitHub Actions" (one-time, by hand or `gh api`).
- `docs/index.md` frontmatter: `meta.url: https://fand.github.io/glide/`,
  `meta.description`, and an OG image if there is a good one.
- The site lives under `/glide/`, so every URL in the deck and the template
  must be relative (`./...`), never root-relative (`/...`).
- Add the docs URL to `package.json` `homepage` and the repo's About link.

## Checks

- After the first deploy: the page at `https://fand.github.io/glide/` loads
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
