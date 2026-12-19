import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "../src/runtime/parse.ts";
import { resolveTransition } from "../src/runtime/transitions/index.ts";
import { parseFrontmatter } from "../src/runtime/frontmatter.ts";
import { escapeScriptText, renderHtml, unescapeScriptText } from "../src/cli/template.ts";

test("frontmatter", () => {
  const { meta, body } = parseFrontmatter(
    [
      "---",
      "title: My talk",
      "lang: ja",
      "theme: latte",
      "transition: swipe left",
      "duration: 1.5",
      "layout: center",
      "css: ./style.css",
      "foo: bar",
      "header:",
      "  - Kyoto.js",
      "  - [GitHub](https://github.com/fand/glide)",
      "---",
      "# Hi",
    ].join("\n"),
  );
  assert.equal(meta.title, "My talk");
  assert.equal(meta.lang, "ja");
  assert.equal(meta.theme, "latte");
  assert.deepEqual(meta.transition, { name: "swipe", args: ["left"] });
  assert.equal(meta.duration, 1.5);
  assert.equal(meta.layout, "center");
  assert.equal(meta.css, "./style.css");
  assert.deepEqual(meta.data, { foo: "bar" });
  assert.deepEqual(meta.header, [
    { text: "Kyoto.js" },
    { text: "GitHub", url: "https://github.com/fand/glide" },
  ]);
  assert.equal(body, "# Hi");
});

test("inline header list", () => {
  const { meta } = parseFrontmatter("---\nheader: a | [b](c)\n---\n");
  assert.deepEqual(meta.header, [{ text: "a" }, { text: "b", url: "c" }]);
});

test("no frontmatter", () => {
  const { meta, body } = parseFrontmatter("# Hi\n");
  assert.deepEqual(meta, { header: [], scripts: [], shaderFiles: {}, transitionDefs: {}, data: {} });
  assert.equal(body, "# Hi\n");
});

test("defaults", () => {
  const { slides } = parse("# One\n");
  assert.equal(slides.length, 1);
  const s = slides[0];
  assert.equal(s.index, 0);
  assert.deepEqual(s.transition, { name: "swipe", args: [] });
  assert.equal(s.duration, 0.5);
  assert.equal(s.layout, "normal");
  assert.equal(s.theme, undefined);
  assert.equal(s.live, undefined);
  assert.equal(s.gpu, undefined);
  assert.deepEqual(s.data, {});
  assert.equal(s.htmlRight, undefined);
  assert.match(s.html, /<h1[^>]*>One<\/h1>/);
});

test("split ignores --- in code fences", () => {
  const md = [
    "# A",
    "```yaml",
    "---",
    "key: v",
    "---",
    "```",
    "~~~~",
    "---",
    "```",
    "---",
    "~~~~",
    "---",
    "# B",
    "---  ",
    "# C",
    "---",
    "",
  ].join("\n");
  const { slides } = parse(md);
  assert.equal(slides.length, 3);
  assert.match(slides[0].html, /hljs-attr">key:/);
  assert.match(slides[0].html, /---\n```\n---/);
  assert.match(slides[1].html, /B/);
  assert.match(slides[2].html, /C/);
  assert.deepEqual(
    slides.map((s) => s.index),
    [0, 1, 2],
  );
});

test("directives override frontmatter", () => {
  const md = [
    "---",
    "transition: zoom",
    "duration: 2",
    "theme: frappe",
    "---",
    "# A",
    "---",
    "<!-- transition: swipe left -->",
    "<!-- duration: 0.3 -->",
    "",
    "<!-- layout: center -->",
    "<!-- theme: red_white -->",
    "<!-- live -->",
    "<!-- note: hello world -->",
    "<!-- flag -->",
    "# B",
    "<!-- not: a directive -->",
  ].join("\n");
  const { meta, slides } = parse(md);
  assert.equal(meta.theme, "frappe");
  assert.deepEqual(slides[0].transition, { name: "zoom", args: [] });
  assert.equal(slides[0].duration, 2);
  assert.equal(slides[0].theme, undefined);

  const b = slides[1];
  assert.deepEqual(b.transition, { name: "swipe", args: ["left"] });
  assert.equal(b.duration, 0.3);
  assert.equal(b.layout, "center");
  assert.equal(b.theme, "red_white");
  assert.equal(b.live, true);
  assert.deepEqual(b.data, { note: "hello world", flag: true });
  assert.doesNotMatch(b.html, /transition/);
  assert.match(b.html, /<!-- not: a directive -->/);
});

test("bad directive values fall back", () => {
  const { slides } = parse("<!-- duration: abc -->\n<!-- layout: weird -->\n# A");
  assert.equal(slides[0].duration, 0.5);
  assert.equal(slides[0].layout, "normal");
});

test("two-column split", () => {
  const md = [
    "<!-- layout: two-column -->",
    "Left",
    "```",
    "|||",
    "```",
    "|||",
    "# Right",
  ].join("\n");
  const { slides } = parse(md);
  assert.match(slides[0].html, /Left/);
  assert.match(slides[0].html, /\|\|\|/);
  assert.match(slides[0].htmlRight ?? "", /Right/);
});

test("two-column lifts leading headings into a full-width head", () => {
  const md = ["<!-- layout: two-column -->", "", "# Title", "", "## Sub", "", "left", "|||", "right"].join(
    "\n",
  );
  const { slides } = parse(md);
  assert.match(slides[0].htmlHead ?? "", /<h1>Title<\/h1>[\s\S]*<h2>Sub<\/h2>/);
  assert.doesNotMatch(slides[0].html, /Title|Sub/);
  assert.match(slides[0].html, /left/);

  const noHead = parse("<!-- layout: two-column -->\nleft\n\n# Not head\n|||\nright");
  assert.equal(noHead.slides[0].htmlHead, undefined);
  assert.match(noHead.slides[0].html, /Not head/);
});

test("code highlight and raw html", () => {
  const { slides } = parse('```js\nconst a = 1;\n```\n\n<img src="a.png" class="center w-20"/>');
  assert.match(slides[0].html, /<code class="hljs language-js">/);
  assert.match(slides[0].html, /hljs-keyword/);
  assert.match(slides[0].html, /<img src="a.png" class="center w-20"\/>/);
});

test("script text escaping round-trips", () => {
  for (const s of ["a</script>b", "<!-- x -->", "<\\/script", "<\\\\!--", "plain"]) {
    const e = escapeScriptText(s);
    assert.doesNotMatch(e, /<\/script|<!--/i);
    assert.equal(unescapeScriptText(e), s);
  }
});

test("transition block in frontmatter", () => {
  const { slides, meta } = parse(
    ["---", "transition:", "  type: pixelsort", "  direction: left", "  blockSize: 16", "  loop: true", "  ease: linear", "duration: 2", "---", "# A"].join("\n"),
  );
  assert.deepEqual(meta.transition, {
    name: "pixelsort",
    args: [],
    params: { direction: "left", blockSize: 16, loop: true },
    ease: "linear",
  });
  assert.equal(slides[0].duration, 2);
});

test("transitionDefs names expand on slides; duration order", () => {
  const md = [
    "---",
    "duration: 0.5",
    "transitionDefs:",
    "  melt:",
    "    type: pixelsort",
    "    direction: right",
    "    duration: 1.5",
    "---",
    "<!-- transition: melt -->",
    "# A",
    "---",
    "<!-- transition: melt down -->",
    "<!-- duration: 3 -->",
    "# B",
    "---",
    "<!-- transition: swipe -->",
    "# C",
  ].join("\n");
  const [a, b, c] = parse(md).slides;
  assert.deepEqual(a.transition, { name: "pixelsort", args: [], params: { direction: "right" }, duration: 1.5 });
  assert.equal(a.duration, 1.5);
  // Words after the def name stay, but named params win over them.
  assert.deepEqual(b.transition.args, ["down"]);
  assert.equal(b.duration, 3);
  assert.deepEqual(resolveTransition(b.transition)?.params, { direction: "right" });
  assert.equal(c.duration, 0.5);
});

test("back transition and duration with |", () => {
  const md = [
    "---",
    "transition: swipe | fade",
    "duration: 1 | 0.3",
    "transitionDefs:",
    "  slow:",
    "    type: crossfade",
    "    duration: 2",
    "---",
    "# A",
    "---",
    "<!-- transition: zoom_in | slow -->",
    "<!-- duration: 3 -->",
    "# B",
    "---",
    "<!-- transition: zoom_in |  -->",
    "# C",
    "---",
    "<!-- transition: | crossfade -->",
    "<!-- duration: | 0.7 -->",
    "# D",
  ].join("\n");
  const [a, b, c, d] = parse(md).slides;
  assert.equal(a.transition.name, "swipe");
  assert.equal(a.duration, 1);
  assert.equal(a.transitionBack?.name, "fade");
  assert.equal(a.durationBack, 0.3);
  // Slide `duration` is for going forward only; the def's duration wins for back.
  assert.equal(b.transition.name, "zoom_in");
  assert.equal(b.duration, 3);
  assert.equal(b.transitionBack?.name, "crossfade");
  assert.equal(b.durationBack, 2);
  // Empty right side: reverse playback of `transition`.
  assert.equal(c.transitionBack, undefined);
  assert.equal(c.durationBack, 0.3);
  // Empty left side keeps the deck's forward transition.
  assert.equal(d.transition.name, "swipe");
  assert.equal(d.transitionBack?.name, "crossfade");
  assert.equal(d.durationBack, 0.7);
});

test("no | : back is the forward transition in reverse", () => {
  const [a] = parse("<!-- transition: fade -->\n<!-- duration: 2 -->\n# A").slides;
  assert.equal(a.transitionBack, undefined);
  assert.equal(a.durationBack, 2);
});

test("hide directive", () => {
  const md = ["<!-- hide -->", "# A", "---", "<!-- hide: true -->", "# B", "---", "<!-- hide: false -->", "# C", "---", "# D"].join(
    "\n",
  );
  const hidden = parse(md).slides.map((s) => s.hidden);
  assert.deepEqual(hidden, [true, true, false, undefined]);
  assert.equal(parse(md).slides[0].data.hide, undefined);
});

test("params by name win over words", (t) => {
  t.mock.method(console, "warn", () => {});
  const r = resolveTransition({ name: "pixelsort", args: ["up"], params: { direction: "left" } });
  assert.deepEqual(r?.params, { direction: "left" });
  assert.deepEqual(resolveTransition({ name: "glitch", args: [], params: { amount: 2 } })?.params, { amount: 2 });
});

test("seekBar", () => {
  assert.equal(parseFrontmatter("---\ntitle: a\n---\n").meta.seekBar, undefined);
  assert.equal(parseFrontmatter("---\nseekBar: false\n---\n").meta.seekBar, false);
  assert.equal(parseFrontmatter("---\nseek_bar: true\n---\n").meta.seekBar, true);
});

test("printSize", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  assert.deepEqual(parseFrontmatter("---\nprintSize: 960x540\n---\n").meta.printSize, { width: 960, height: 540 });
  assert.deepEqual(parseFrontmatter("---\nprint_size: 1920 X 1080\n---\n").meta.printSize, { width: 1920, height: 1080 });
  assert.equal(parseFrontmatter("---\ntitle: a\n---\n").meta.printSize, undefined);
  assert.equal(warn.mock.callCount(), 0);
  for (const bad of ["960", "0x540", "big", "960x540px"]) {
    assert.equal(parseFrontmatter(`---\nprintSize: ${bad}\n---\n`).meta.printSize, undefined);
  }
  assert.equal(warn.mock.callCount(), 4);
});

test("html lang", () => {
  assert.match(renderHtml({ md: "", title: "t" }), /<html lang="en">/);
  assert.match(renderHtml({ md: "", title: "t", lang: "ja" }), /<html lang="ja">/);
});

test("section carries over to later slides", () => {
  const md = [
    "# A",
    "---",
    "<!-- section: Part 1 -->",
    "# B",
    "---",
    "# C",
    "---",
    "<!-- section: 第2部 DOMの外側 -->",
    "# D",
    "---",
    "<!-- section -->",
    "# E",
  ].join("\n");
  const { slides } = parse(md);
  assert.deepEqual(
    slides.map((s) => s.section),
    [undefined, "Part 1", "Part 1", "第2部 DOMの外側", undefined],
  );
  assert.deepEqual(slides[1].data, {});
});

test("class directive", () => {
  const md = [
    "<!-- class: wide -->",
    "# A",
    "---",
    "<!-- class: no-label wide -->",
    "# B",
    "---",
    "<!-- class:   a \t b  -->",
    "# C",
    "---",
    "# D",
    "---",
    "<!-- class -->",
    "# E",
    "---",
    "<!-- class: a -->",
    "<!-- class: b c -->",
    "# F",
  ].join("\n");
  const { slides } = parse(md);
  assert.deepEqual(
    slides.map((s) => s.classes),
    [["wide"], ["no-label", "wide"], ["a", "b"], [], [], ["b", "c"]],
  );
  for (const s of slides) {
    assert.equal("class" in s.data, false);
  }
});

test("script frontmatter: scalar and list", () => {
  assert.deepEqual(parseFrontmatter("---\nscript: ./bg.js\n---\n").meta.scripts, ["./bg.js"]);
  const { meta } = parseFrontmatter(
    ["---", "script:", "  - ./a.js", '  - "./b.mjs"', "title: T", "---", ""].join("\n"),
  );
  assert.deepEqual(meta.scripts, ["./a.js", "./b.mjs"]);
  assert.equal(meta.title, "T");
  assert.deepEqual(meta.data, {});
});

test("step defaults", () => {
  const { meta, stepDefaults } = parse("# A\n");
  assert.equal(meta.stepTransition, undefined);
  assert.equal(meta.stepDuration, undefined);
  assert.deepEqual(stepDefaults, { transition: { name: "crossfade", args: [] }, duration: 0.3 });
});

test("stepTransition / stepDuration in frontmatter", () => {
  const { meta, stepDefaults } = parse(
    ["---", "stepTransition: glitch 2", "stepDuration: 0.8", "transition: zoom", "---", "# A"].join("\n"),
  );
  assert.deepEqual(meta.stepTransition, { name: "glitch", args: ["2"] });
  assert.equal(meta.stepDuration, 0.8);
  assert.deepEqual(meta.transition, { name: "zoom", args: [] });
  assert.deepEqual(stepDefaults, { transition: { name: "glitch", args: ["2"] }, duration: 0.8 });
});

test("stepTransition block and transitionDefs name", () => {
  const block = parse(
    ["---", "stepTransition:", "  type: swipe", "  direction: up", "  duration: 1", "transition: zoom", "---", "# A"].join("\n"),
  );
  assert.deepEqual(block.meta.stepTransition, { name: "swipe", args: [], params: { direction: "up" }, duration: 1 });
  assert.deepEqual(block.meta.transition, { name: "zoom", args: [] });
  // The transition's own duration stays on it; stepDuration falls back to the default.
  assert.equal(block.stepDefaults.duration, 0.3);

  const named = parse(
    ["---", "transitionDefs:", "  melt:", "    type: pixelsort", "    direction: right", "stepTransition: melt", "---", "# A"].join("\n"),
  );
  assert.deepEqual(named.stepDefaults.transition, { name: "pixelsort", args: [], params: { direction: "right" } });
});

test("bad stepDuration is ignored", () => {
  const { meta, stepDefaults } = parse("---\nstepDuration: abc\n---\n# A");
  assert.equal(meta.stepDuration, undefined);
  assert.equal(stepDefaults.duration, 0.3);
});

test("markdown links: external ones open in a new tab", () => {
  const { slides } = parse(
    "[a](https://example.com) [b](./b.html) [c](/c) [d](#3) <https://e.com> [f](mailto:x@y.z)",
  );
  const html = slides[0].html;
  assert.match(html, /<a target="_blank" rel="noopener" href="https:\/\/example.com">a<\/a>/);
  assert.match(html, /<a href=".\/b.html">b<\/a>/);
  assert.match(html, /<a href="\/c">c<\/a>/);
  assert.match(html, /<a href="#3">d<\/a>/);
  assert.match(html, /<a target="_blank" rel="noopener" href="https:\/\/e.com">/);
  assert.match(html, /<a target="_blank" rel="noopener" href="mailto:x@y.z">f<\/a>/);
});

test("raw HTML links keep their own target", () => {
  const { slides } = parse('<a href="https://example.com">x</a>');
  assert.doesNotMatch(slides[0].html, /_blank/);
});

test("frontmatter: meta block", async () => {
  const { parseFrontmatter } = await import("../src/runtime/frontmatter.ts");
  const { meta } = parseFrontmatter("---\nmeta:\n  description: Hi\n  image: './c.png'\n  url: https://x.dev/\ntheme: latte\n---\n# a\n");
  assert.equal(meta.description, "Hi");
  assert.equal(meta.image, "./c.png");
  assert.equal(meta.theme, "latte");
  assert.equal(meta.url, "https://x.dev/");
  assert.deepEqual(meta.data, {});
});
