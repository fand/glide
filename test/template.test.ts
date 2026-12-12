import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TEMPLATE, renderHtml, TemplateError } from "../src/cli/template.ts";
import { parseFrontmatter } from "../src/runtime/frontmatter.ts";

const page = (head: string, body: string, html = '<html lang="ja">') =>
  `<!doctype html>\n${html}\n  <head>\n${head}\n  </head>\n  <body>\n${body}\n  </body>\n</html>\n`;

test("template frontmatter key", () => {
  assert.equal(parseFrontmatter("---\ntemplate: ./page.html\n---\n").meta.template, "./page.html");
  assert.equal(parseFrontmatter("---\ntitle: a\n---\n").meta.template, undefined);
});

test("default template keeps the old page shape", () => {
  assert.equal(renderHtml({ md: "", title: "t" }), renderHtml({ md: "", title: "t", template: DEFAULT_TEMPLATE }));
  const html = renderHtml({ md: "# Hi", title: "t" });
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta charset="utf-8" \/>\n {4}<meta name="viewport"/);
  assert.match(html, /<div id="glide-root"><\/div>\n {4}<script type="text\/markdown" id="glide-md"># Hi<\/script>/);
  assert.match(html, /root: document\.getElementById\("glide-root"\)/);
  assert.doesNotMatch(html, /name="glide"/);
});

test("template: head and deck go into the placeholders", () => {
  const template = page(
    '    <meta name="glide">\n    <link rel="author" href="https://example.com/me">',
    '    <div id="mask"></div>\n    <div id="glide-root"></div>\n    <script src="./after.js"></script>',
  );
  const html = renderHtml({ md: "# A $& $1", title: "Talk", template, liveReload: true });
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /<title>Talk<\/title>/);
  assert.match(html, /<\/style>\n {4}<link rel="author"/);
  // Template body before the deck, the deck, then the template body after it.
  const order = ['id="mask"', 'id="glide-root"', 'id="glide-md"', "./glide.js", "Glide.run", "/__events", "./after.js"];
  const at = order.map((s) => html.indexOf(s));
  assert.ok(at.every((i) => i >= 0), String(at));
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  // `$` in the markdown is kept as is.
  assert.match(html, /# A \$& \$1<\/script>/);
});

test("template: tags the template has win", () => {
  const template = page(
    [
      '    <meta charset="UTF-8">',
      "    <meta name='viewport' content='width=1280'>",
      "    <title>Mine</title>",
      '    <meta property="og:image" content="https://cdn/x.png">',
      '    <link rel="canonical" href="https://mine/">',
      "    <meta name=glide>",
    ].join("\n"),
    '    <div id="glide-root"></div>\n    <svg><title>icon</title></svg>',
    "<html>",
  );
  const html = renderHtml({ md: "", title: "T", lang: "de", image: "./a.png", url: "https://x/", template });
  assert.doesNotMatch(html, /utf-8/);
  assert.doesNotMatch(html, /width=device-width/);
  assert.doesNotMatch(html, /<title>T<\/title>/);
  assert.doesNotMatch(html, /https:\/\/x\/a\.png" \/>\n {4}<meta property="og/);
  assert.equal(html.match(/property="og:image"/g)?.length, 1);
  assert.equal(html.match(/rel="canonical"/g)?.length, 1);
  assert.match(html, /<meta property="og:title" content="T" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/x\/" \/>/);
  // No lang in the template: the frontmatter's.
  assert.match(html, /<html lang="de">/);
});

test("template: an SVG <title> in the body does not hide glide's", () => {
  const template = page("    <meta name=\"glide\" />", '    <div id="glide-root"></div>\n    <svg><title>x</title></svg>');
  assert.match(renderHtml({ md: "", title: "T", template }), /<title>T<\/title>/);
});

test("template: placeholders must be there once, outside comments", () => {
  const err = (template: string) => {
    let e: unknown;
    try {
      renderHtml({ md: "", title: "t", template });
    } catch (x) {
      e = x;
    }
    assert.ok(e instanceof TemplateError, `expected TemplateError for ${template}`);
    return (e as Error).message;
  };
  assert.match(err(page("", '<div id="glide-root"></div>')), /missing placeholder <meta name="glide">/);
  assert.match(err(page('<meta name="glide">', "")), /missing placeholder <div id="glide-root"><\/div>/);
  assert.match(
    err(page('<meta name="glide">', '<div id="glide-root"></div><div id="glide-root"></div>')),
    /appears 2 times/,
  );
  assert.match(
    err(page('<!-- <meta name="glide"> -->', '<div id="glide-root"></div>')),
    /missing placeholder <meta name="glide">/,
  );
  assert.match(err(page("", '<div id="glide-root"></div><meta name="glide">')), /must come before/);
});
