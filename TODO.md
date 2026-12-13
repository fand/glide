# TODO

## Before release

- [ ] Pick a new name. "glide" clashes with Glide.js. Rename the package, CLI command, README and repo together.

## Features

- [ ] Speaker notes syntax (e.g. everything after `<!-- notes -->` in a slide).
- [ ] Presenter view: `/presenter` with the next slide, notes and a timer, kept in sync with the main window (`BroadcastChannel`).
- [ ] Transitions over `file://`: inline assets as data URLs in `glide build` (e.g. `--inline`).
- [x] PDF export (optional).

## Quality

- [ ] e2e test: `test/e2e/` drives a deck in headless Chrome and checks deck events and console errors. Still to do: blank frames and one-frame blinks (reuse the CDP screencast + brightness scripts used during development).
- [ ] Run the CLI on Windows (`start` to open the browser, paths).

## Known issues

- [ ] In the fallback (no HTML-in-Canvas), a cross-origin iframe shows the slide background mid-transition instead of black. dom-to-canvas drops the iframe; a placeholder element during capture would fix it.
- [ ] When leaving a parked slide, an animated canvas or video freezes on the still copy for about 130 ms before the transition starts.

## Watch

- [ ] crbug.com/540532973 (nested canvas drawn at the wrong size). When it is fixed, check whether vfx-js can stop redrawing nested canvases. The second bug (a nested canvas clipped to a box at the element's origin) is not reported upstream.
