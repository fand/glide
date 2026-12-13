---
title: glide docs
theme: mocha
template: ./page.html
css: ./docs.css
---

<!-- section: Intro -->
<!-- layout: center -->

# glide

Markdown slides with GPU transitions

---

## Features

- Write slides in Markdown, split on `---`
- GPU transitions in WebGL, with HTML-in-Canvas
- Steps, themes, layouts, slide scripts
- `glide build` for a static site, `glide pdf` for a PDF

---

## Quick start

```sh
npm i -g @fand/glide
glide slide.md
glide build -o out slide.md
```

---
<!-- section: Markdown -->
<!-- layout: two-column -->

## Layouts

`normal` is the default. `center` puts everything in the middle.

|||

`two-column` splits the slide on `|||`. This is the right column.

---
<!-- hide -->

## Hidden slide

Not in the menu.

---

## Themes

| Group | Names |
| --- | --- |
| Catppuccin | `mocha`, `macchiato`, `frappe`, `latte` |
| glide v1 | `red_white`, `red_black`, `blue_white`, ... |
