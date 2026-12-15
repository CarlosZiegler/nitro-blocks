import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import { catalog, type CatalogEntry } from "../src/data/catalog";
import { familyExports } from "./exports";
import { rewriteHref } from "./readme";
import { clip, shots } from "./media";
import { install } from "../src/lib/samples";
import { slugify } from "./markdown";

const slugs = new Set(catalog.map((e) => e.slug));

// A few upstream READMEs use plain text for API declarations. Mark these as code
// before handing prose to the translator or the MDX compiler.
function markIdentifiers(body: string, heading: string) {
  let headers: string[] = [];
  let fence = false;
  return body
    .split("\n")
    .map((line) => {
      if (line.startsWith("```")) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      if (!line.startsWith("|")) {
        headers = [];
        if (heading === "Props" && /^### (?:[A-Z]\w*\.?)+(?:, (?:[A-Z]\w*\.?)+)*$/.test(line))
          return line.replace(/[A-Z][\w.]*/g, (name) => "`" + name + "`");
        return line;
      }
      const cells = line
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim());
      if (!headers.length) {
        headers = cells;
        return line;
      }
      return (
        "| " +
        cells
          .map((value, i) => {
            if (!value || /^(?:[-: ]+|—)$/.test(value) || value.includes("`")) return value;
            const column = headers[i];
            if (
              ["Action", "Signature", "Prop", "Type", "Part", "Primitive", "Controller"].includes(
                column,
              )
            )
              return "`" + value + "`";
            if (
              column === "Default" &&
              /^(?:false|true|null|undefined|[-.\w]+|[A-Z]\w*(?:, [A-Z]\w*)+)$/.test(value) &&
              !/^(?:required|none)$/i.test(value)
            )
              return "`" + value + "`";
            if (column === "Arguments" && /[{}(]|^(boolean|string|number)$/.test(value))
              return "`" + value + "`";
            return value;
          })
          .join(" | ") +
        " |"
      );
    })
    .join("\n");
}
function propSections(body: string, familyName: string) {
  if (!body.startsWith("### ")) return `### \`${familyName}\`\n\n${body}`;
  return body
    .split(/^### /m)
    .filter(Boolean)
    .map((part) => {
      const [title, ...lines] = part.trimEnd().split("\n");
      const names = title.replaceAll("\`", "").split(/,\s*|\s+and\s+/);
      if (!names.every((name) => /^[A-Z][\w.]*$/.test(name))) return "### " + part.trimEnd();
      const [first, ...rest] = names;
      const anchor = slugify(title);
      return [
        `### \`${first}\` [#${anchor}]\n${lines.join("\n")}`,
        ...rest.map(
          (name) => `### \`${name}\`\n\nSee [\`${first}\`](#${anchor}) for shared props.`,
        ),
      ].join("\n\n");
    })
    .join("\n\n");
}

export async function familyDocument(entry: CatalogEntry) {
  const directory = "packages/nitroui-kit/src/components/" + entry.slug;
  const sourcePath = directory + "/README.md";
  const text = readFileSync("../../" + sourcePath, "utf8")
    .replace(/^# [^\n]*\n/, "")
    .replace(/\]\(([^\s)]+)\)/g, (_, href) => `](${rewriteHref(href, entry.slug, slugs)})`);
  const headings = fromMarkdown(text).children.flatMap((node) => {
    if (node.type !== "heading" || node.depth !== 2) return [];
    const { start, end } = node.position!;
    const title = text
      .slice(start.offset, end.offset)
      .match(/^ {0,3}##[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/);
    return title ? [{ title: title[1].trim(), start: start.offset!, end: end.offset! }] : [];
  });
  const intro = text.slice(0, headings[0]?.start);
  const sections = new Map<string, string>();
  for (const [index, { title, end }] of headings.entries()) {
    if (sections.has(title)) throw new Error(`Duplicate ## ${title} in ${entry.slug}/README.md`);
    sections.set(title, text.slice(end, headings[index + 1]?.start).trim());
  }
  for (const required of ["Usage", "Props", "Accessibility"]) {
    if (!sections.get(required)) throw new Error(`Missing ${required} for ${entry.slug}`);
  }
  const { components, primitives } = familyExports(entry.slug);
  const module = await import(resolve("../..", directory, "primitive.ts"));
  const parts = [...new Set<string>(primitives.flatMap((name) => module[name]?.parts ?? []))];
  const styles = sections.get("Customization") ?? sections.get("Styles");
  const preview = shots(entry.slug).some((shot) => shot.appearance !== "glass") || clip(entry.slug);
  const related = catalog.filter(
    (f) => f.slug !== entry.slug && new RegExp("\\b" + f.name + "\\b").test(intro),
  );
  related.push(
    ...catalog
      .filter((f) => f.slug !== entry.slug && f.category === entry.category)
      .sort(
        (a, b) =>
          Math.abs(catalog.indexOf(a) - catalog.indexOf(entry)) -
          Math.abs(catalog.indexOf(b) - catalog.indexOf(entry)),
      ),
  );
  const blocks = [
    "## Installation",
    "The `nitroui-kit` npm package is coming soon ([early access](/docs/installation/#early-access)). Install the package or copy this component into your app with shadcn.",
    `\`\`\`sh
${install}
\`\`\``,
    `\`\`\`ts
import { ${components.join(", ")} } from "nitroui-kit/${entry.slug}";
\`\`\``,
    "### Add with shadcn",
    "Copies this component’s variants, slots and styles into `src/ui/`. The native core and theme engine stay in `nitroui-kit`. See [Add with shadcn](/docs/installation/#add-with-shadcn).",
    `\`\`\`sh
npx shadcn@latest add https://nitroui.zietec.dev/r/${entry.slug}.json
\`\`\``,
    "## Usage",
    sections.get("Usage")!,
    ...(preview ? ["<AppearancePreview />"] : []),
  ];
  for (const [heading, content] of [
    ["Anatomy", sections.get("Anatomy")],
    ["Props", sections.get("Props")],
    ["Variants and sizes", sections.get("Variants and sizes")],
    ["States", sections.get("States")],
    ["Controlled", sections.get("Controlled")],
    ["Layout", sections.get("Layout")],
    [
      "Liquid Glass",
      entry.glass
        ? [
            sections.get("Liquid Glass"),
            "See [Liquid Glass](/docs/liquid-glass/) for availability and fallback behavior.",
          ]
            .filter(Boolean)
            .join("\n\n")
        : sections.get("Liquid Glass"),
    ],
    [
      "Customization",
      [
        "See [Theming](/docs/theming/) for shared tokens and [Styling components](/docs/styles/) for per-part overrides.",
        parts.length && !/^Parts:/m.test(styles ?? "")
          ? "| Style parts |\n| --- |\n| " + parts.map((part) => `\`${part}\``).join(", ") + " |"
          : "",
        styles,
      ]
        .filter(Boolean)
        .join("\n\n"),
    ],
    ["Controller API", sections.get("Controller API")],
    ["Agent API", sections.get("Agent API")],
    ["Accessibility", sections.get("Accessibility")],
    ["Platform notes", sections.get("Platform notes")],
  ] as const) {
    if (!content) continue;
    let body = markIdentifiers(content, heading);
    if (heading === "Props") body = propSections(body, entry.name);
    if (heading === "Controller API" && !body.includes("useState(")) {
      body =
        "See [Controllers and values](/docs/controllers/) for attaching a controller to a mounted component.\n\n" +
        body;
    }
    blocks.push("## " + heading, body);
  }
  blocks.push(
    "## Related",
    [...new Set(related)]
      .slice(0, 3)
      .map((e) => `- [${e.name}](/docs/components/${e.slug}/) — ${e.summary}`)
      .join("\n"),
  );
  return { sourcePath, body: blocks.join("\n\n") };
}
