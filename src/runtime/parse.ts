import { Marked, Renderer } from "marked";
import hljs from "highlight.js/lib/common";
import {
  DEFAULT_DURATION,
  DEFAULT_STEP_DURATION,
  DEFAULT_STEP_TRANSITION,
  DEFAULT_TRANSITION,
  parseFrontmatter,
  parseLayout,
  parseNumber,
  parseTransition,
  splitBack,
  type Frontmatter,
  type Layout,
  type Transition,
} from "./frontmatter.ts";

/** One slide, as `glide.slides` holds it. */
export type Slide = {
  /** Its index in the deck, from 0. */
  index: number;
  /** Rendered HTML. The left column in `two-column`. */
  html: string;
  /** two-column: leading headings of the left column, shown full width above both columns. */
  htmlHead?: string;
  /** two-column: the right column. */
  htmlRight?: string;
  /** Transition into this slide. */
  transition: Transition;
  /** Seconds, for `transition`. */
  duration: number;
  /** Used when going back from this slide. Unset = `transition` played in reverse. */
  transitionBack?: Transition;
  /** Seconds, when going back from this slide. */
  durationBack: number;
  /** `<!-- layout -->` of this slide, else the deck layout. */
  layout: Layout;
  /** `<!-- theme -->` of this slide. Unset = the deck theme. */
  theme?: string;
  /**
   * Re-capture every frame. Unset = automatic (on when the slide has
   * <script>, <video>, <canvas>, <iframe> or a GIF).
   */
  live?: boolean;
  /** false: show as plain DOM above the GPU stage (no capture, no transition). Unset = automatic. */
  gpu?: boolean;
  /** `<!-- hide -->`: ←/→ skip it in the live deck. It stays in print / PDF and `#N` still opens it. */
  hidden?: boolean;
  /** Section name from `<!-- section: ... -->`. Later slides keep it until the next one. */
  section?: string;
  /** Classes from `<!-- class: a b -->`, added to the section after glide's own. This slide only. */
  classes: string[];
  /** Other `<!-- key: value -->` directives. */
  data: Record<string, string | true>;
};

/** Deck-wide defaults for `data-step` elements. */
export type StepDefaults = {
  /** `stepTransition`, with `transitionDefs` names expanded. */
  transition: Transition;
  /**
   * `stepDuration` or the default. A duration in an element's `data-step` and the
   * transition's own `duration` beat it, as with slides.
   */
  duration: number;
};

/** What `parse()` returns. */
export type ParsedDeck = {
  /** The frontmatter. */
  meta: Frontmatter;
  /** Every slide, hidden ones too. */
  slides: Slide[];
  /** Defaults for `data-step` elements. */
  stepDefaults: StepDefaults;
};

const marked = new Marked({
  gfm: true,
  renderer: {
    code({ text, lang }) {
      const name = (lang ?? "").match(/^\S*/)?.[0] ?? "";
      const language = name && hljs.getLanguage(name) ? name : "plaintext";
      const html =
        language === "plaintext"
          ? escapeHtml(text)
          : hljs.highlight(text, { language }).value;
      return `<pre><code class="hljs language-${language}">${html}</code></pre>\n`;
    },
    // Like Slidev: links that do not start with `.`, `/` or `#` open in a new tab.
    link(token) {
      const html = Renderer.prototype.link.call(this, token);
      return isExternalHref(token.href) && html.startsWith("<a ")
        ? `<a target="_blank" rel="noopener" ${html.slice(3)}`
        : html;
    },
  },
});

/** True for hrefs that leave the deck: anything not starting with `.`, `/` or `#`. */
export function isExternalHref(href: string): boolean {
  return href !== "" && !"./#".includes(href[0]);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Split `src` on lines equal to `sep`, ignoring lines inside fenced code blocks. */
export function splitOutsideFences(src: string, sep: string): string[] {
  const parts: string[] = [];
  let cur: string[] = [];
  let fence: string | null = null;
  for (const line of src.split("\n")) {
    const f = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence === null && f) {
      fence = f[1];
    } else if (
      fence !== null &&
      f &&
      f[1][0] === fence[0] &&
      f[1].length >= fence.length &&
      f[2].trim() === ""
    ) {
      fence = null;
    } else if (fence === null && line.trimEnd() === sep) {
      parts.push(cur.join("\n"));
      cur = [];
      continue;
    }
    cur.push(line);
  }
  parts.push(cur.join("\n"));
  return parts;
}

/** Read leading `<!-- key: value -->` / `<!-- key -->` lines. */
export function parseDirectives(src: string): {
  directives: Record<string, string | true>;
  body: string;
} {
  const directives: Record<string, string | true> = {};
  const lines = src.split("\n");
  let i = 0;
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === "") {
      continue;
    }
    const m = t.match(/^<!--\s*([\w-]+)\s*(?::\s*(.*?))?\s*-->$/);
    if (!m) {
      break;
    }
    directives[m[1]] = m[2] === undefined || m[2] === "" ? true : m[2];
  }
  return { directives, body: lines.slice(i).join("\n") };
}

/**
 * Replace a `transitionDefs` name with its def. Words and params written
 * with the name win over the def's.
 */
export function expandTransition(t: Transition, defs: Record<string, Transition>): Transition {
  const def = defs[t.name.toLowerCase()];
  if (!def) {
    return t;
  }
  const out: Transition = { name: def.name, args: t.args.length > 0 ? t.args : def.args };
  if (def.params || t.params) {
    out.params = { ...def.params, ...t.params };
  }
  const duration = t.duration ?? def.duration;
  if (duration !== undefined) {
    out.duration = duration;
  }
  const ease = t.ease ?? def.ease;
  if (ease) {
    out.ease = ease;
  }
  return out;
}

/** Split leading ATX heading lines (blank lines between are fine) off `src`. */
export function splitLeadingHeadings(src: string): { head: string; body: string } {
  const lines = src.split("\n");
  let end = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^#{1,6}(\s|$)/.test(line)) {
      end = i + 1;
    } else if (line !== "") {
      break;
    }
  }
  return { head: lines.slice(0, end).join("\n"), body: lines.slice(end).join("\n") };
}

function renderMarkdown(src: string): string {
  return marked.parse(src, { async: false }) as string;
}

/**
 * Parse a deck without showing it: frontmatter, slides and their HTML.
 * Needs no DOM.
 *
 * @param md Markdown source, with frontmatter.
 * @example
 * ```js
 * import { parse } from "@fand/glide";
 *
 * const { meta, slides } = parse(md);
 * console.log(meta.title, slides.length);
 * ```
 */
export function parse(md: string): ParsedDeck {
  const { meta, body } = parseFrontmatter(md);
  const chunks = splitOutsideFences(body, "---");

  const slides: Slide[] = [];
  let section: string | undefined;
  for (const chunk of chunks) {
    const { directives, body: src } = parseDirectives(chunk);
    if (src.trim() === "" && Object.keys(directives).length === 0) {
      continue;
    }

    const slide: Slide = {
      index: slides.length,
      html: "",
      transition: meta.transition ?? { name: DEFAULT_TRANSITION, args: [] },
      duration: DEFAULT_DURATION,
      transitionBack: meta.transitionBack,
      durationBack: DEFAULT_DURATION,
      layout: meta.layout ?? "normal",
      theme: undefined,
      classes: [],
      data: {},
    };

    let duration: number | undefined;
    let durationBack: number | undefined;
    for (const [key, value] of Object.entries(directives)) {
      const str = value === true ? "" : value;
      switch (key) {
        case "transition": {
          const [fwd, back] = splitBack(str);
          if (fwd) {
            slide.transition = parseTransition(fwd);
          }
          if (back !== undefined) {
            // Empty right side: play `transition` in reverse, even if the deck sets a back one.
            slide.transitionBack = back ? parseTransition(back) : undefined;
          }
          break;
        }
        case "duration": {
          const [fwd, back] = splitBack(str);
          duration = parseNumber(fwd) ?? duration;
          durationBack = (back === undefined ? undefined : parseNumber(back)) ?? durationBack;
          break;
        }
        case "layout":
          slide.layout = parseLayout(str) ?? slide.layout;
          break;
        case "theme":
          slide.theme = str || undefined;
          break;
        case "live":
          slide.live = value === true || str !== "false";
          break;
        case "gpu":
          slide.gpu = value === true || str !== "false";
          break;
        case "hide":
          slide.hidden = value === true || str !== "false";
          break;
        case "no-gpu":
          slide.gpu = false;
          break;
        case "section":
          // `<!-- section -->` with no name clears it.
          section = str || undefined;
          break;
        case "class":
          slide.classes = str.split(/\s+/).filter((c) => c !== "");
          break;
        default:
          slide.data[key] = value;
      }
    }

    slide.section = section;
    slide.transition = expandTransition(slide.transition, meta.transitionDefs);
    // Slide directive, then the transition's own, then the deck's.
    slide.duration = duration ?? slide.transition.duration ?? meta.duration ?? DEFAULT_DURATION;
    if (slide.transitionBack) {
      slide.transitionBack = expandTransition(slide.transitionBack, meta.transitionDefs);
      slide.durationBack =
        durationBack ?? slide.transitionBack.duration ?? meta.durationBack ?? meta.duration ?? DEFAULT_DURATION;
    } else {
      slide.durationBack = durationBack ?? meta.durationBack ?? slide.duration;
    }

    if (slide.layout === "two-column") {
      const [left, ...rest] = splitOutsideFences(src, "|||");
      const { head, body } = splitLeadingHeadings(left);
      if (head) {
        slide.htmlHead = renderMarkdown(head);
      }
      slide.html = renderMarkdown(body);
      slide.htmlRight = renderMarkdown(rest.join("\n"));
    } else {
      slide.html = renderMarkdown(src);
    }
    slides.push(slide);
  }

  const stepDefaults: StepDefaults = {
    transition: expandTransition(
      meta.stepTransition ?? { name: DEFAULT_STEP_TRANSITION, args: [] },
      meta.transitionDefs,
    ),
    duration: meta.stepDuration ?? DEFAULT_STEP_DURATION,
  };

  return { meta, slides, stepDefaults };
}
