---
title: Template demo
template: ./template.html
lang: en
meta:
  description: A glide deck in its own HTML page
---

<!-- layout: center -->

# Template demo

This deck runs inside `examples/template.html`.

---

## What the template adds

- A favicon and `theme-color` in `<head>`
- A loading screen above `#glide-root`
- A script below `#glide-root` that puts the slide number in the tab title

---
<!-- layout: center -->

## Try it

`glide examples/template.md`

`glide build -o out examples/template.md`
