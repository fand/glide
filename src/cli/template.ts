export type TemplateOpts = {
  md: string;
  title: string;
  /** HTML `lang`. Default `en`. */
  lang?: string;
  description?: string;
  /** og:image. Relative paths resolve against `url` when set. */
  image?: string;
  /** Public URL of the deck. */
  url?: string;
  theme?: string;
  baseUrl?: string;
  liveReload?: boolean;
  /** false turns off WebGL transitions. */
  transitions?: boolean;
  /** Custom transition shaders: name -> GLSL source. */
  shaders?: Record<string, string>;
  /** User page with `<meta name="glide">` and `<div id="glide-root"></div>`. Default: DEFAULT_TEMPLATE. */
  template?: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * `</script` and `<!--` would break out of the raw-text script element.
 * Add one backslash after `<` (plus any backslashes already there) so the
 * page can undo it exactly with UNESCAPE_JS.
 */
export function escapeScriptText(s: string): string {
  return s.replace(/<(\\*)(\/script|!--)/gi, "<$1\\$2");
}

export function unescapeScriptText(s: string): string {
  return s.replace(/<(\\*)\\(\/script|!--)/gi, "<$1$2");
}

const UNESCAPE_JS = String.raw`.replace(/<(\\*)\\(\/script|!--)/gi, "<$1$2")`;

function absUrl(u: string, base?: string): string {
  if (!base) {
    return u;
  }
  try {
    return new URL(u, base).href;
  } catch {
    return u;
  }
}

type HeadTag = { html: string; skip: RegExp };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches a `<meta>` with `attr="key"` (any quoting). */
function metaRe(attr: string, key: string): RegExp {
  return new RegExp(`<meta\\b[^>]*\\s${attr}\\s*=\\s*["']?${escapeRe(key)}(?=["'\\s/>])`, "i");
}

/** canonical link, description, Open Graph and Twitter card tags. */
function metaTags(opts: TemplateOpts): HeadTag[] {
  const tags: HeadTag[] = [];
  const add = (attr: string, key: string, value?: string) => {
    if (value) {
      tags.push({ html: `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`, skip: metaRe(attr, key) });
    }
  };
  const image = opts.image ? absUrl(opts.image, opts.url) : undefined;
  if (opts.url) {
    tags.push({
      html: `<link rel="canonical" href="${escapeHtml(opts.url)}" />`,
      skip: /<link\b[^>]*\srel\s*=\s*["']?canonical(?=["'\s/>])/i,
    });
  }
  add("name", "description", opts.description);
  add("property", "og:type", "website");
  add("property", "og:title", opts.title);
  add("property", "og:description", opts.description);
  add("property", "og:url", opts.url);
  add("property", "og:image", image);
  add("name", "twitter:card", image ? "summary_large_image" : "summary");
  add("name", "twitter:title", opts.title);
  add("name", "twitter:description", opts.description);
  add("name", "twitter:image", image);
  return tags;
}

export function renderMetaTags(opts: TemplateOpts): string {
  return metaTags(opts).map((t) => `\n    ${t.html}`).join("");
}

const RELOAD_JS = `new EventSource("/__events").onmessage = () => location.reload();`;

/**
 * The runtime loads as a classic script (IIFE build exposing `Glide`):
 * Chrome blocks module scripts on file://, and the export must open from disk.
 */
/**
 * JSON for an inline script. `<` becomes `\u003c`, so `</script` and `<!--`
 * inside strings (e.g. shader source) cannot end the element.
 */
export function serializeForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** The page used without a `template:`. */
export const DEFAULT_TEMPLATE = `<!doctype html>
<html>
  <head>
    <meta name="glide" />
  </head>
  <body>
    <div id="glide-root"></div>
  </body>
</html>
`;

const HEAD_SLOT = /<meta\s+name\s*=\s*(?:"glide"|'glide'|glide)\s*\/?>/gi;
const ROOT_SLOT = /<div\s+id\s*=\s*(?:"glide-root"|'glide-root'|glide-root)\s*>\s*<\/div>/gi;
const HEAD_NAME = '<meta name="glide">';
const ROOT_NAME = '<div id="glide-root"></div>';

export class TemplateError extends Error {}

/** `html` with comments blanked out (same length), so searches skip them. */
function maskComments(html: string): string {
  return html.replace(/<!--[\s\S]*?(?:-->|$)/g, (c) => " ".repeat(c.length));
}

/** The one match of `re` in `masked`, or a TemplateError naming the placeholder. */
function findSlot(masked: string, re: RegExp, name: string): { start: number; end: number } {
  const found = [...masked.matchAll(re)];
  if (found.length !== 1) {
    throw new TemplateError(
      found.length === 0
        ? `template: missing placeholder ${name}`
        : `template: placeholder ${name} appears ${found.length} times; keep one`,
    );
  }
  return { start: found[0].index, end: found[0].index + found[0][0].length };
}

/** Whitespace before `index` on its line, to indent the inserted lines. */
function indentAt(html: string, index: number): string {
  const line = html.slice(html.lastIndexOf("\n", index - 1) + 1, index);
  return /^[ \t]*$/.test(line) ? line : "";
}

/**
 * Put glide's head and deck into the template page.
 * `<meta name="glide">` becomes the head (tags the template already has are
 * skipped); `<div id="glide-root"></div>` gets the deck scripts right after it.
 */
export function renderHtml(opts: TemplateOpts): string {
  const template = opts.template ?? DEFAULT_TEMPLATE;
  const masked = maskComments(template);
  const head = findSlot(masked, HEAD_SLOT, HEAD_NAME);
  const root = findSlot(masked, ROOT_SLOT, ROOT_NAME);
  if (head.start > root.start) {
    throw new TemplateError(`template: ${HEAD_NAME} must come before ${ROOT_NAME}`);
  }

  const runOpts: Record<string, unknown> = {};
  if (opts.theme) {
    runOpts.theme = opts.theme;
  }
  if (opts.baseUrl) {
    runOpts.baseUrl = opts.baseUrl;
  }
  if (opts.transitions === false) {
    runOpts.transitions = false;
  }
  if (opts.shaders && Object.keys(opts.shaders).length > 0) {
    runOpts.shaders = opts.shaders;
  }
  const runOptsJs = serializeForScript(runOpts);

  const headTags: HeadTag[] = [
    { html: '<meta charset="utf-8" />', skip: /<meta\b[^>]*\scharset\s*=/i },
    {
      html: '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      skip: metaRe("name", "viewport"),
    },
    { html: `<title>${escapeHtml(opts.title)}</title>`, skip: /<title[\s>]/i },
    ...metaTags(opts),
    { html: "<style>\n  html, body { margin: 0; background: #1e1e2e; }\n</style>", skip: /(?!)/ },
  ];
  // Only the part before the deck counts, so e.g. an SVG <title> in the body does not.
  const before = masked.slice(0, root.start);
  const headIndent = indentAt(template, head.start);
  const headHtml = headTags
    .filter((t) => !t.skip.test(before))
    .map((t) => t.html.replace(/\n/g, `\n${headIndent}`))
    .join(`\n${headIndent}`);

  const bodyIndent = indentAt(template, root.start);
  const bodyHtml = [
    ROOT_NAME,
    `<script type="text/markdown" id="glide-md">${escapeScriptText(opts.md)}</script>`,
    '<script src="./glide.js"></script>',
    "<script>",
    "  window.glide = Glide.run(",
    `    document.getElementById("glide-md").textContent${UNESCAPE_JS},`,
    `    { ...${runOptsJs}, root: document.getElementById("glide-root") },`,
    "  );",
    "</script>",
    ...(opts.liveReload ? [`<script>${RELOAD_JS}</script>`] : []),
  ].join(`\n${bodyIndent}`);

  // `<html lang>`: the template's wins.
  let out =
    template.slice(0, head.start) + headHtml + template.slice(head.end, root.start) + bodyHtml + template.slice(root.end);
  const htmlTag = maskComments(out).match(/<html\b[^>]*>/i);
  if (htmlTag?.index !== undefined && !/\slang\s*=/i.test(htmlTag[0])) {
    const at = htmlTag.index + "<html".length;
    out = `${out.slice(0, at)} lang="${escapeHtml(opts.lang || "en")}"${out.slice(at)}`;
  }
  return out;
}
