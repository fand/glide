// Generate the API section of docs/index.md from the TSDoc in src/runtime.
//
//   node --experimental-strip-types scripts/gen-api.ts          # write
//   node --experimental-strip-types scripts/gen-api.ts --check  # exit 1 if stale
//
// Every export of src/runtime/index.ts must be on a page below, and every
// export and field must have a doc comment. Otherwise the script fails.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { parse } from "../src/runtime/parse.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "src/runtime/index.ts");
const docPath = path.join(root, "docs/index.md");

const BEGIN = "<!-- BEGIN API REFERENCE: made by `pnpm docs:api` from src/runtime. Do not edit by hand. -->";
const END = "<!-- END API REFERENCE -->";

type Page = {
  title: string;
  /**
   * Exported names, `Glide.name` for a method of the glide object, or
   * `# Heading` for a heading that puts the items after it one level down.
   */
  items: string[];
  /** Show the page one level down in the menu, under the last page without `sub`. */
  sub?: boolean;
};

// One page per main object, with all its fields and methods. A page with
// `sub` holds types that would make the page above too long.
const PAGES: Page[] = [
  { title: "run()", items: ["run", "RunOpts"] },

  {
    title: "Glide",
    items: [
      "Glide",
      "# Methods",
      "Glide.on",
      "Glide.mount",
      "Glide.waitFor",
      "Glide.next",
      "Glide.prev",
      "Glide.goto",
      "Glide.destroy",
      "Glide.setSwapHandler",
      "Glide.setStepHandler",
      "Glide.setPlainDom",
      "# Types",
      "MountContext",
      "GlideScript",
    ],
  },
  {
    title: "Events",
    items: ["GlideEvents", "TransitionDetail", "ChangeDetail", "StepDetail", "Direction"],
    sub: true,
  },
  { title: "Handlers", items: ["SwapHandler", "SwapContext", "StepHandler", "StepContext"], sub: true },

  { title: "Transition", items: ["Transition", "registerTransition", "TransitionDef", "TransitionParams"] },

  { title: "parse()", items: ["parse", "ParsedDeck", "StepDefaults"] },
  { title: "Slide", items: ["Slide", "Layout"] },
  { title: "Frontmatter", items: ["Frontmatter", "HeaderItem", "PrintSize"] },

  {
    title: "Constants",
    items: [
      "DEFAULT_THEME",
      "DEFAULT_TRANSITION",
      "DEFAULT_DURATION",
      "DEFAULT_STEP_TRANSITION",
      "DEFAULT_STEP_DURATION",
      "DEFAULT_PRINT_SIZE",
    ],
  },
];

const errors = new Set<string>();

// --- Read the source -------------------------------------------------------

const program = ts.createProgram([entry], {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  noEmit: true,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
const entryFile = program.getSourceFile(entry)!;

/** Exported name -> its declaration. */
const exportsByName = new Map<string, ts.Declaration>();
for (const sym of checker.getExportsOfModule(checker.getSymbolAtLocation(entryFile)!)) {
  const real = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
  const decl = real.declarations?.[0];
  if (decl) {
    exportsByName.set(sym.name, decl);
  }
}

type Doc = { text: string; params: Map<string, string>; examples: string[] };

function docOf(node: ts.Node): Doc {
  const doc: Doc = { text: "", params: new Map(), examples: [] };
  // A `const` keeps its doc on the statement, not the declaration.
  const host = ts.isVariableDeclaration(node) ? node.parent.parent : node;
  for (const j of ts.getJSDocCommentsAndTags(host)) {
    if (!ts.isJSDoc(j)) {
      continue;
    }
    doc.text = (ts.getTextOfJSDocComment(j.comment) ?? "").trim();
    for (const tag of j.tags ?? []) {
      const text = (ts.getTextOfJSDocComment(tag.comment) ?? "").trim();
      if (ts.isJSDocParameterTag(tag)) {
        doc.params.set(tag.name.getText(), text);
      } else if (tag.tagName.text === "example") {
        doc.examples.push(text);
      }
    }
  }
  return doc;
}

function need(doc: Doc, what: string): Doc {
  if (!doc.text) {
    errors.add(`no doc comment: ${what}`);
  }
  return doc;
}

/** Source text with the whitespace collapsed, for one line. */
function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").replace(/\(\s/g, "(").replace(/,\s\)/g, ")").trim();
}

/** Drop the indent the source gives lines after the first. */
function dedent(s: string): string {
  const lines = s.split("\n");
  const rest = lines.slice(1).filter((l) => l.trim() !== "");
  const cut = rest.length > 0 ? Math.min(...rest.map((l) => l.match(/^ */)![0].length)) : 0;
  return [lines[0], ...lines.slice(1).map((l) => l.slice(cut))].join("\n");
}

type Member = {
  name: string;
  optional: boolean;
  readonly: boolean;
  type: string;
  /** Source text with its line breaks, for code blocks. */
  sig: string;
  method: boolean;
  node: ts.Node;
  doc: Doc;
};

/** Fields of an object type, following `A & { ... }` into `A`. */
function membersOf(type: ts.TypeNode, owner: string): Member[] {
  if (ts.isTypeLiteralNode(type)) {
    return type.members.map((m) => {
      const name = m.name?.getText() ?? "";
      const method = ts.isMethodSignature(m);
      const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) : undefined;
      return {
        name,
        optional: !!(m as ts.PropertySignature).questionToken,
        readonly: !!mods?.some((x) => x.kind === ts.SyntaxKind.ReadonlyKeyword),
        type: method
          ? oneLine(m.getText().replace(/;$/, ""))
          : oneLine((m as ts.PropertySignature).type?.getText() ?? "unknown"),
        sig: dedent(m.getText().replace(/;$/, "")),
        method,
        node: m,
        doc: need(docOf(m), `${owner}.${name}`),
      };
    });
  }
  if (ts.isIntersectionTypeNode(type)) {
    return type.types.flatMap((t) => membersOf(t, owner));
  }
  if (ts.isTypeReferenceNode(type)) {
    const sym = checker.getSymbolAtLocation(type.typeName);
    const real = sym && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
    const decl = real?.declarations?.[0];
    if (decl && ts.isTypeAliasDeclaration(decl)) {
      return membersOf(decl.type, decl.name.text);
    }
  }
  return [];
}

const isObjectType = (t: ts.TypeNode): boolean =>
  ts.isTypeLiteralNode(t) ||
  (ts.isIntersectionTypeNode(t) && t.types.some((p) => ts.isTypeLiteralNode(p)));

// --- Render ----------------------------------------------------------------

/** Escape `<` and `>` outside code spans, so `<section>` stays text. */
function escapeText(s: string): string {
  return s
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/</g, "&lt;").replace(/>/g, "&gt;")))
    .join("");
}

const cell = (s: string): string => oneLine(s).replace(/\|/g, "\\|");

/** Page title -> slide number (1-based), filled before rendering. */
const slideOf = new Map<string, number>();
/** Exported name -> page title. */
const pageOf = new Map<string, string>();

/** `Foo`, `Foo[]` or `Foo | null` with a link when `Foo` has a page. */
function typeCell(type: string): string {
  const m = type.match(/^([A-Z]\w*)((?:\[\])?(?: \| null)?)$/);
  const page = m && pageOf.get(m[1]);
  if (m && page) {
    return `[\`${cell(type)}\`](#${slideOf.get(page)})`;
  }
  return `\`${cell(type)}\``;
}

function fieldTable(members: Member[]): string[] {
  const out = ["| Name | Type | Description |", "| --- | --- | --- |"];
  for (const m of members) {
    const name = `\`${m.name}${m.optional ? "?" : ""}\``;
    out.push(`| ${name} | ${typeCell(m.type)} | ${cell(escapeText(m.doc.text))} |`);
  }
  return out;
}

function examples(doc: Doc): string[] {
  return doc.examples.flatMap((e) => ["", e]);
}

function renderFunction(name: string, decl: ts.FunctionDeclaration): string[] {
  const doc = need(docOf(decl), name);
  const params = decl.parameters.map((p) => oneLine(p.getText()));
  const ret = decl.type ? `: ${oneLine(decl.type.getText())}` : "";
  const out = ["```ts", `function ${name}(${params.join(", ")})${ret}`, "```", "", escapeText(doc.text)];
  if (decl.parameters.length > 0) {
    out.push("", "| Param | Description |", "| --- | --- |");
    for (const p of decl.parameters) {
      const pname = p.name.getText();
      const text = doc.params.get(pname);
      if (!text) {
        errors.add(`no @param doc: ${name}(${pname})`);
      }
      out.push(`| \`${pname}\` | ${cell(escapeText(text ?? ""))} |`);
    }
  }
  return [...out, ...examples(doc)];
}

const METHOD = "Glide.";

/** Methods of the glide object, by name. */
function glideMethods(): Map<string, Member> {
  const decl = exportsByName.get("Glide");
  const all = decl && ts.isTypeAliasDeclaration(decl) ? membersOf(decl.type, "Glide") : [];
  return new Map(all.filter((m) => m.method).map((m) => [m.name, m]));
}
const methods = glideMethods();

/** The heading of an item: `run()`, `glide.on()`, `Slide`. */
function label(name: string): string {
  if (name.startsWith(METHOD)) {
    return `glide.${name.slice(METHOD.length)}()`;
  }
  const decl = exportsByName.get(name);
  return decl && ts.isFunctionDeclaration(decl) ? `${name}()` : name;
}

/** Lines of one item, under a heading of `heading` (`###`), or none. */
function renderItem(name: string, heading: string | null): string[] {
  const out = heading ? [`${heading} ${label(name)}`, ""] : [];
  if (name.startsWith(METHOD)) {
    const m = methods.get(name.slice(METHOD.length));
    if (!m) {
      errors.add(`no such method: ${name}`);
      return [];
    }
    return [...out, "```ts", m.sig, "```", "", escapeText(m.doc.text), ...examples(m.doc)];
  }
  const decl = exportsByName.get(name);
  if (!decl) {
    errors.add(`not exported from src/runtime/index.ts: ${name}`);
    return [];
  }
  if (ts.isFunctionDeclaration(decl)) {
    return [...out, ...renderFunction(name, decl)];
  }
  if (ts.isTypeAliasDeclaration(decl)) {
    const doc = need(docOf(decl), name);
    if (isObjectType(decl.type)) {
      const fields = membersOf(decl.type, name).filter((m) => !(name === "Glide" && m.method));
      return [...out, escapeText(doc.text), ...examples(doc), "", ...fieldTable(fields)];
    }
    const params = decl.typeParameters ? `<${decl.typeParameters.map((p) => p.getText()).join(", ")}>` : "";
    return [
      ...out,
      "```ts",
      `type ${name}${params} = ${oneLine(decl.type.getText())}`,
      "```",
      "",
      escapeText(doc.text),
      ...examples(doc),
    ];
  }
  errors.add(`cannot render ${name} (${ts.SyntaxKind[decl.kind]})`);
  return out;
}

function renderConstants(names: string[]): string[] {
  const out = ["| Name | Value | Description |", "| --- | --- | --- |"];
  for (const name of names) {
    const decl = exportsByName.get(name);
    if (!decl || !ts.isVariableDeclaration(decl) || !decl.initializer) {
      errors.add(`not a const: ${name}`);
      continue;
    }
    const doc = need(docOf(decl), name);
    out.push(`| \`${name}\` | \`${cell(decl.initializer.getText())}\` | ${cell(escapeText(doc.text))} |`);
  }
  return out;
}

/** Items of a page. The first one has no heading when it names the page. */
function renderPage(page: Page): string[] {
  const out: string[] = [];
  let level = "###";
  page.items.forEach((n, i) => {
    if (i > 0) {
      out.push("");
    }
    if (n.startsWith("# ")) {
      out.push(`### ${n.slice(2)}`);
      level = "####";
      return;
    }
    const named = i === 0 && label(n) === page.title;
    out.push(...renderItem(n, page.items.length > 1 && !named ? level : null));
  });
  return out;
}

type Slide = { title: string; sub: boolean; body: () => string[] };

function slides(): Slide[] {
  return PAGES.map((page) => {
    const consts = page.items.every((n) => {
      const d = exportsByName.get(n);
      return d && ts.isVariableDeclaration(d);
    });
    return {
      title: page.title,
      sub: !!page.sub,
      body: () => (consts ? renderConstants(page.items) : renderPage(page)),
    };
  });
}

// --- Write -----------------------------------------------------------------

const md = fs.readFileSync(docPath, "utf8");
const b = md.indexOf(BEGIN);
const e = md.indexOf(END);
if (b < 0 || e < b) {
  console.error(`gen-api: docs/index.md needs the markers:\n${BEGIN}\n${END}`);
  process.exit(1);
}

const isHeading = (n: string) => n.startsWith("# ");
const listed = new Set(PAGES.flatMap((p) => p.items.filter((n) => !isHeading(n))));
for (const name of exportsByName.keys()) {
  if (!listed.has(name)) {
    errors.add(`export not on a page in scripts/gen-api.ts: ${name}`);
  }
}
for (const name of methods.keys()) {
  if (!listed.has(METHOD + name)) {
    errors.add(`method not on a page in scripts/gen-api.ts: ${METHOD}${name}`);
  }
}
for (const page of PAGES) {
  for (const n of page.items.filter((x) => !isHeading(x))) {
    if (pageOf.has(n)) {
      errors.add(`on two pages: ${n}`);
    }
    pageOf.set(n, page.title);
  }
}

const list = slides();
// Slides before the marker, so links can point at slide numbers.
const offset = parse(md.slice(0, b)).slides.length;
list.forEach((s, i) => slideOf.set(s.title, offset + i + 1));

// `<!-- nav: sub -->` lands in `slide.data.nav`; docs/page.html indents those pages.
// `api` lets docs.css keep code at full size on these long, scrolling pages.
const body = list
  .map((s) =>
    ["<!-- class: api -->", ...(s.sub ? ["<!-- nav: sub -->"] : []), "", `## ${s.title}`, "", ...s.body()].join("\n"),
  )
  .join("\n\n---\n");
const generated = `${BEGIN}\n\n---\n${body}\n\n${END}`;
const next = md.slice(0, b) + generated + md.slice(e + END.length);

if (errors.size > 0) {
  console.error(`gen-api: ${errors.size} error(s):\n${[...errors].map((x) => `  - ${x}`).join("\n")}`);
  process.exit(1);
}

if (process.argv.includes("--check")) {
  if (next !== md) {
    console.error("gen-api: docs/index.md is out of date. Run `pnpm docs:api`.");
    process.exit(1);
  }
  console.log("gen-api: docs/index.md is up to date");
} else if (next !== md) {
  fs.writeFileSync(docPath, next);
  console.log(`gen-api: wrote ${list.length} slides to docs/index.md`);
} else {
  console.log("gen-api: docs/index.md is up to date");
}
