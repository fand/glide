import fs from "node:fs";
import path from "node:path";
import { renderHtml, TemplateError } from "./template.ts";
import { loadShaders } from "./shaders.ts";
import { parseFrontmatter } from "../runtime/frontmatter.ts";

export type PageOpts = {
  theme?: string;
  transitions?: boolean;
  liveReload?: boolean;
  /** Template HTML to use instead of reading the frontmatter's `template:` (build passes a rewritten copy). */
  template?: string;
};

/** Absolute path of the frontmatter's `template:`, relative to the markdown. */
export function templatePath(mdPath: string, value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  if (/^([a-z][\w+.-]*:|\/\/)/i.test(value)) {
    throw new TemplateError(`template: must be a local file, got '${value}'`);
  }
  return path.resolve(path.dirname(mdPath), value);
}

export async function readTemplate(file: string): Promise<string> {
  try {
    return await fs.promises.readFile(file, "utf8");
  } catch {
    throw new TemplateError(`template: cannot read '${path.relative(process.cwd(), file) || file}'`);
  }
}

/** The deck's `index.html`, shared by `serve` (and so `pdf`) and `build`. */
export async function renderPage(mdPath: string, md: string, opts: PageOpts): Promise<string> {
  const { meta } = parseFrontmatter(md);
  const file = opts.template === undefined ? templatePath(mdPath, meta.template) : undefined;
  return renderHtml({
    md,
    title: meta.title ?? path.basename(mdPath, ".md"),
    lang: meta.lang,
    description: meta.description,
    image: meta.image,
    url: meta.url,
    theme: opts.theme,
    transitions: opts.transitions,
    shaders: await loadShaders(mdPath, md),
    liveReload: opts.liveReload,
    template: opts.template ?? (file ? await readTemplate(file) : undefined),
  });
}
