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
  items: string[];
  /** For `Glide`: put these method groups on their own pages, after the table. */
  methods?: { title: string; names: string[] }[];
};

const PAGES: Page[] = [
  { title: "run()", items: ["run"] },
  { title: "RunOpts", items: ["RunOpts"] },
  {
    title: "The glide object",
    items: ["Glide"],
    methods: [
      { title: "glide.on()", names: ["on"] },
      { title: "glide.mount()", names: ["mount"] },
      { title: "glide.waitFor()", names: ["waitFor"] },
      { title: "Navigation", names: ["next", "prev", "goto"] },
      { title: "glide.destroy()", names: ["destroy"] },
      { title: "Hooks for transitions", names: ["setSwapHandler", "setStepHandler", "setPlainDom"] },
    ],
  },
  { title: "Events", items: ["GlideEvents"] },
  { title: "TransitionDetail", items: ["TransitionDetail"] },
  { title: "ChangeDetail, StepDetail", items: ["ChangeDetail", "StepDetail", "Direction"] },
  { title: "Scripts", items: ["GlideScript", "MountContext"] },
  { title: "registerTransition()", items: ["registerTransition"] },
  { title: "TransitionDef", items: ["TransitionDef", "TransitionParams"] },
  { title: "SwapHandler", items: ["SwapHandler", "SwapContext"] },
  { title: "StepHandler", items: ["StepHandler", "StepContext"] },
  { title: "parse()", items: ["parse"] },
  { title: "ParsedDeck", items: ["ParsedDeck", "StepDefaults"] },
  { title: "Slide", items: ["Slide"] },
  { title: "Frontmatter", items: ["Frontmatter"] },
  { title: "Transition", items: ["Transition", "Layout", "HeaderItem", "PrintSize"] },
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

function renderMethods(owner: string, members: Member[]): string[] {
  const out: string[] = [];
  for (const m of members) {
    if (out.length > 0) {
      out.push("");
    }
    if (members.length > 1) {
      out.push(`### glide.${m.name}()`, "");
    }
    out.push("```ts", m.sig, "```", "", escapeText(m.doc.text), ...examples(m.doc));
  }
  return out;
}

/** Lines of one item; `heading` is set when the page has more than one. */
function renderItem(name: string, heading: boolean): string[] {
  const decl = exportsByName.get(name);
  if (!decl) {
    errors.add(`not exported from src/runtime/index.ts: ${name}`);
    return [];
  }
  const out = heading ? [`### ${name}`, ""] : [];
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

type Slide = { title: string; body: () => string[] };

function slides(): Slide[] {
  const out: Slide[] = [];
  for (const page of PAGES) {
    const consts = page.items.every((n) => {
      const d = exportsByName.get(n);
      return d && ts.isVariableDeclaration(d);
    });
    out.push({
      title: page.title,
      body: () =>
        consts
          ? renderConstants(page.items)
          : page.items.flatMap((n, i) => [...(i > 0 ? [""] : []), ...renderItem(n, page.items.length > 1 && n !== page.title)]),
    });
    if (!page.methods) {
      continue;
    }
    const decl = exportsByName.get(page.items[0]);
    const methods =
      decl && ts.isTypeAliasDeclaration(decl) ? membersOf(decl.type, page.items[0]).filter((m) => m.method) : [];
    const listed = new Set(page.methods.flatMap((g) => g.names));
    for (const m of methods) {
      if (!listed.has(m.name)) {
        errors.add(`method not on a page: ${page.items[0]}.${m.name}`);
      }
    }
    for (const group of page.methods) {
      const ms = group.names.map((n) => methods.find((m) => m.name === n));
      if (ms.some((m) => !m)) {
        errors.add(`no such method in ${group.title}: ${group.names.join(", ")}`);
        continue;
      }
      out.push({ title: group.title, body: () => renderMethods(page.items[0], ms as Member[]) });
    }
  }
  return out;
}

// --- Write -----------------------------------------------------------------

const md = fs.readFileSync(docPath, "utf8");
const b = md.indexOf(BEGIN);
const e = md.indexOf(END);
if (b < 0 || e < b) {
  console.error(`gen-api: docs/index.md needs the markers:\n${BEGIN}\n${END}`);
  process.exit(1);
}

const listed = new Set(PAGES.flatMap((p) => p.items));
for (const name of exportsByName.keys()) {
  if (!listed.has(name)) {
    errors.add(`export not on a page in scripts/gen-api.ts: ${name}`);
  }
}
for (const page of PAGES) {
  for (const n of page.items) {
    pageOf.set(n, page.title);
  }
}

const list = slides();
// Slides before the marker, so links can point at slide numbers.
const offset = parse(md.slice(0, b)).slides.length;
list.forEach((s, i) => slideOf.set(s.title, offset + i + 1));

const body = list.map((s) => [`## ${s.title}`, "", ...s.body()].join("\n")).join("\n\n---\n\n");
const generated = `${BEGIN}\n\n---\n\n${body}\n\n${END}`;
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
