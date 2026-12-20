/** Slide layout. */
export type Layout = "normal" | "center" | "two-column";

/** One `header:` item, shown at the top right. */
export type HeaderItem = {
  /** Shown text. */
  text: string;
  /** Link target. Unset = plain text. */
  url?: string;
};

export type TransitionEase = "smoothstep" | "linear";

/** A transition, as written in the frontmatter or a slide directive. */
export type Transition = {
  /** Transition name, e.g. `pixelsort`. */
  name: string;
  /** Words after the name, e.g. `right` in `pixelsort right`. */
  args: string[];
  /** Constructor params for the transition class, e.g. `{ direction: "right" }`. */
  params?: Record<string, string | number | boolean>;
  /** Seconds. Beats the deck's `duration`, loses to a slide's `<!-- duration -->`. */
  duration?: number;
  /** Ease curve. Unset = the transition's default. */
  ease?: TransitionEase;
};

/** Page size in px. */
export type PrintSize = {
  /** Width in px. */
  width: number;
  /** Height in px. */
  height: number;
};

/** Deck options from the frontmatter. */
export type Frontmatter = {
  /** Page title. */
  title?: string;
  /** HTML `lang`, e.g. `ja`. */
  lang?: string;
  /** From the `meta:` block: `<meta name="description">` and `og:description`. */
  description?: string;
  /** From the `meta:` block: `og:image` / `twitter:image`. Relative paths resolve against `url`. */
  image?: string;
  /** From the `meta:` block: public URL of the deck, for `og:url` and absolute `og:image`. */
  url?: string;
  /** Deck theme. */
  theme?: string;
  /** Deck transition. */
  transition?: Transition;
  /** Seconds, for `transition`. */
  duration?: number;
  /** For going back (`transition: zoom_in | fade`). Unset = `transition` played in reverse. */
  transitionBack?: Transition;
  /** For going back (`duration: 3 | 1`). */
  durationBack?: number;
  /** Transition for `data-step` elements. Same syntax as `transition`. */
  stepTransition?: Transition;
  /** Seconds, for `data-step` elements. */
  stepDuration?: number;
  /** Deck layout. */
  layout?: Layout;
  /** Items shown at the top right. */
  header: HeaderItem[];
  /** Extra stylesheet, relative to the markdown. */
  css?: string;
  /** HTML page the CLI puts the deck into (`<meta name="glide">` and `<div id="glide-root">`), relative to the markdown. */
  template?: string;
  /** Scripts run once when the deck starts (also in print mode), relative to the markdown. `.mjs` loads as a module. */
  scripts: string[];
  /** `seekBar: false` turns off the seek bar on the page counter. Unset = on. */
  seekBar?: boolean;
  /** Page size in px for print mode (`printSize: 960x540`). Unset = DEFAULT_PRINT_SIZE. */
  printSize?: PrintSize;
  /** Custom shaders from `transitionDefs`: name -> path, relative to the markdown. */
  shaderFiles: Record<string, string>;
  /** Named transitions from `transitionDefs`, e.g. `melt: { type: pixelsort, ... }`. */
  transitionDefs: Record<string, Transition>;
  /** Other keys. */
  data: Record<string, string>;
};

/** Transition when the deck sets none. */
export const DEFAULT_TRANSITION = "swipe";
/** Seconds, when the deck sets none. */
export const DEFAULT_DURATION = 0.5;
/** Step transition when the deck sets none. */
export const DEFAULT_STEP_TRANSITION = "crossfade";
/** Step seconds, when the deck sets none. */
export const DEFAULT_STEP_DURATION = 0.3;
/** Print / PDF page size when the deck sets none. */
export const DEFAULT_PRINT_SIZE: PrintSize = { width: 1280, height: 720 };

const LAYOUTS: Layout[] = ["normal", "center", "two-column"];

function unquote(s: string): string {
  const m = s.match(/^(["'])(.*)\1$/);
  return m ? m[2] : s;
}

export function parseHeaderItem(s: string): HeaderItem {
  const t = unquote(s.trim());
  const m = t.match(/^\[(.*)\]\((.*)\)$/);
  return m ? { text: m[1], url: m[2] } : { text: t };
}

/** `a | b` -> `["a", "b"]`; `a` -> `["a", undefined]`. Both trimmed. */
export function splitBack(s: string): [string, string | undefined] {
  const i = s.indexOf("|");
  return i < 0 ? [s.trim(), undefined] : [s.slice(0, i).trim(), s.slice(i + 1).trim()];
}

export function parseTransition(s: string): Transition {
  const [name, ...args] = s.trim().split(/\s+/);
  return { name: name || DEFAULT_TRANSITION, args };
}

/** `true` / `false`, a number, or the string itself. */
export function parseValue(s: string): string | number | boolean {
  const t = unquote(s.trim());
  if (t === "true" || t === "false") {
    return t === "true";
  }
  return parseNumber(t) ?? t;
}

/**
 * A transition from block lines like `type: pixelsort`, `direction: right`.
 * `type`, `duration` and `ease` are reserved; other keys become params.
 */
export function parseTransitionBlock(entries: [string, string][]): Transition | undefined {
  let t: Transition | undefined;
  const rest: [string, string][] = [];
  for (const [k, v] of entries) {
    if (k === "type") {
      t = parseTransition(unquote(v));
    } else {
      rest.push([k, v]);
    }
  }
  if (!t) {
    return undefined;
  }
  for (const [k, v] of rest) {
    if (k === "duration") {
      t.duration = parseNumber(v);
    } else if (k === "ease") {
      const e = unquote(v);
      t.ease = e === "linear" || e === "smoothstep" ? e : undefined;
    } else {
      (t.params ??= {})[k] = parseValue(v);
    }
  }
  return t;
}

export function parseLayout(s: string): Layout | undefined {
  return (LAYOUTS as string[]).includes(s) ? (s as Layout) : undefined;
}

/** `960x540` -> `{ width: 960, height: 540 }`; undefined if invalid. */
export function parsePrintSize(s: string): PrintSize | undefined {
  const m = s.trim().match(/^(\d+)\s*x\s*(\d+)$/i);
  if (!m) {
    return undefined;
  }
  const width = Number(m[1]);
  const height = Number(m[2]);
  return width > 0 && height > 0 ? { width, height } : undefined;
}

export function parseNumber(s: string): number | undefined {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) ? n : undefined;
}

const indentOf = (line: string) => line.length - line.trimStart().length;

/**
 * Split a leading `---` block off the input. Supports flat `key: value`, the
 * `header:` list, and nested `key: value` blocks under `transition:`,
 * `stepTransition:`, `transitionDefs:` and `meta:`.
 */
export function parseFrontmatter(md: string): { meta: Frontmatter; body: string } {
  const meta: Frontmatter = { header: [], scripts: [], shaderFiles: {}, transitionDefs: {}, data: {} };
  const src = md.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const m = src.match(/^\s*---[ \t]*\n([\s\S]*?\n)?---[ \t]*(?:\n|$)/);
  if (!m) {
    return { meta, body: src };
  }

  let inHeader = false;
  let inScripts = false;
  let inMeta = false;
  // Lines of the `transition:` or `stepTransition:` block.
  let transitionBlock: { key: "transition" | "stepTransition"; entries: [string, string][] } | null = null;
  const endTransitionBlock = () => {
    if (transitionBlock) {
      meta[transitionBlock.key] = parseTransitionBlock(transitionBlock.entries);
      transitionBlock = null;
    }
  };
  // Inside `transitionDefs:`: the indent of its entries, and the def being read.
  let defsIndent: number | null = null;
  let inDefs = false;
  let def: { name: string; entries: [string, string][] } | null = null;
  const endDef = () => {
    if (def) {
      const t = parseTransitionBlock(def.entries);
      if (t) {
        meta.transitionDefs[def.name] = t;
      } else {
        console.warn(`glide: transitionDefs "${def.name}" has no type; ignoring it.`);
      }
      def = null;
    }
  };
  for (const line of (m[1] ?? "").split("\n")) {
    const t = line.trim();
    if (t === "" || t.startsWith("#")) {
      continue;
    }
    const indent = indentOf(line);
    const nested = indent > 0 ? t.match(/^([\w-]+)\s*:\s*(.*)$/) : null;
    if (transitionBlock) {
      if (nested) {
        transitionBlock.entries.push([nested[1], nested[2].trim()]);
        continue;
      }
      endTransitionBlock();
    }
    if (inMeta) {
      if (nested) {
        const v = unquote(nested[2].trim()) || undefined;
        if (nested[1] === "description" || nested[1] === "image" || nested[1] === "url") {
          meta[nested[1]] = v;
        } else {
          console.warn(`glide: unknown meta key "${nested[1]}"; ignoring it.`);
        }
        continue;
      }
      inMeta = false;
    }
    if (inDefs) {
      if (nested) {
        defsIndent ??= indent;
        if (indent > defsIndent && def) {
          def.entries.push([nested[1], nested[2].trim()]);
          continue;
        }
        if (indent === defsIndent) {
          endDef();
          const name = nested[1].toLowerCase();
          const value = unquote(nested[2].trim());
          if (value) {
            meta.shaderFiles[name] = value;
          } else {
            def = { name, entries: [] };
          }
          continue;
        }
      }
      endDef();
      inDefs = false;
      defsIndent = null;
    }
    if (inHeader) {
      if (t.startsWith("-")) {
        const item = t.slice(1).trim();
        if (item) {
          meta.header.push(parseHeaderItem(item));
        }
        continue;
      }
      inHeader = false;
    }
    if (inScripts) {
      if (t.startsWith("-")) {
        const item = unquote(t.slice(1).trim());
        if (item) {
          meta.scripts.push(item);
        }
        continue;
      }
      inScripts = false;
    }
    const kv = t.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!kv) {
      continue;
    }
    const key = kv[1];
    const value = unquote(kv[2].trim());
    switch (key) {
      case "title":
        meta.title = value;
        break;
      case "lang":
        meta.lang = value || undefined;
        break;
      case "theme":
        meta.theme = value || undefined;
        break;
      case "meta":
        inMeta = value === "";
        break;
      case "transition": {
        if (!value) {
          transitionBlock = { key, entries: [] };
          break;
        }
        const [fwd, back] = splitBack(value);
        if (fwd) {
          meta.transition = parseTransition(fwd);
        }
        if (back) {
          meta.transitionBack = parseTransition(back);
        }
        break;
      }
      case "stepTransition":
        if (value) {
          meta[key] = parseTransition(value);
        } else {
          transitionBlock = { key, entries: [] };
        }
        break;
      case "duration": {
        const [fwd, back] = splitBack(value);
        meta.duration = parseNumber(fwd);
        meta.durationBack = back === undefined ? undefined : parseNumber(back);
        break;
      }
      case "stepDuration":
        meta.stepDuration = parseNumber(value);
        break;
      case "layout":
        meta.layout = parseLayout(value);
        break;
      case "css":
        meta.css = value || undefined;
        break;
      case "template":
        meta.template = value || undefined;
        break;
      case "script":
      case "scripts":
        if (value) {
          meta.scripts.push(value);
        } else {
          inScripts = true;
        }
        break;
      case "seekBar":
      case "seek_bar":
        meta.seekBar = value.toLowerCase() !== "false";
        break;
      case "printSize":
      case "print_size":
        meta.printSize = parsePrintSize(value);
        if (!meta.printSize) {
          console.warn(`glide: bad printSize "${value}"; using the default.`);
        }
        break;
      case "transitionDefs":
        // Only the nested map form is supported; a scalar is ignored.
        inDefs = value === "";
        break;
      case "header":
        if (value) {
          meta.header = value
            .split("|")
            .map(parseHeaderItem)
            .filter((h) => h.text);
        } else {
          inHeader = true;
        }
        break;
      default:
        meta.data[key] = value;
    }
  }

  endTransitionBlock();
  endDef();
  return { meta, body: src.slice(m[0].length) };
}
