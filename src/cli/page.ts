import path from "node:path";
import { renderHtml } from "./template.ts";
import { loadShaders } from "./shaders.ts";
import { parseFrontmatter } from "../runtime/frontmatter.ts";

export type PageOpts = {
  theme?: string;
  transitions?: boolean;
  liveReload?: boolean;
};

/** The deck's `index.html`, shared by `serve` (and so `pdf`) and `build`. */
export async function renderPage(mdPath: string, md: string, opts: PageOpts): Promise<string> {
  const { meta } = parseFrontmatter(md);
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
  });
}
