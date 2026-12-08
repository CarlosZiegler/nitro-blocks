import { comparisonGroups, comparisonSummary, kits } from "./comparison";
import { catalog } from "../src/data/catalog";
import { darkColors, defaultTokens, lightColors } from "../src/data/tokens";
import { hasFamilyExports } from "./exports";
import { glassBehavior } from "./glass";
import { role } from "./color-roles";

const table = (heads: string[], rows: (string | number)[][]) =>
  [heads, heads.map(() => "---"), ...rows].map((row) => "| " + row.join(" | ") + " |").join("\n");
const code = (name: string) => "`" + name + "`";
const label = (kit: (typeof kits)[number]) => (kit.id === "kitA" ? "HeroUI Native" : kit.label);
const url = (kit: (typeof kits)[number]) =>
  kit.id === "kitA" ? "https://heroui.com/en/docs/native/components" : kit.href;
const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export function coverageSummary() {
  const { columns } = comparisonSummary();
  return (
    table(
      ["Kit", "Available", "Partial", "Not available"],
      columns.map((k) => [
        url(k) ? `[${label(k)}](${url(k)})` : label(k),
        k.full,
        k.partial,
        k.missing,
      ]),
    ) +
    "\n\n" +
    columns.map((k) => `- **${label(k)}** — ${k.description}`).join("\n")
  );
}
export function coverageMatrix() {
  return comparisonGroups
    .map((group) => {
      const notes: string[] = [];
      const rows = group.rows.map((row) => [
        row.slug ? `[${row.label}](/docs/components/${row.slug}/)` : row.label,
        ...kits.map((k) => {
          const cell = row.cells[k.id];
          const id = [group.id, slugify(row.label), k.id].join("-");
          if (typeof cell === "object")
            notes.push(`<a id="${id}" />\n\n**${row.label} (${label(k)}).** ${cell.partial}`);
          const value =
            typeof cell === "object" ? `[Partial](#${id})` : cell === "full" ? "✓" : "—";
          return value + (k.id === "kitA" && row.kitAHasPaidMatch ? " · Pro" : "");
        }),
      ]);
      return [
        `### ${group.title} [#group-${group.id}]`,
        table(["Capability", ...kits.map(label)], rows),
        ...notes,
      ].join("\n\n");
    })
    .join("\n\n");
}
export function glassFamilies() {
  return table(
    ["Family", "In this build", "Glass behavior"],
    catalog
      .filter((e) => e.glass)
      .map((e) => [
        `[${e.name}](/docs/components/${e.slug}/)`,
        hasFamilyExports(e.slug) ? "Implemented" : "Planned",
        glassBehavior[e.slug] ?? e.summary,
      ]),
  );
}
export function tokenTable(kind: string) {
  const tokens = defaultTokens.light;
  if (kind === "color")
    return table(
      ["Token", "Light", "Dark", "Use"],
      (Object.keys(lightColors) as (keyof typeof lightColors)[]).map((name) => [
        code(name),
        code(lightColors[name]),
        code(darkColors[name]),
        role(name),
      ]),
    );
  if (kind === "text")
    return table(
      ["Variant", "Size / line", "Weight"],
      Object.entries(tokens.text).map(([name, value]) => [
        code(name),
        `${value.fontSize} / ${value.lineHeight}`,
        code(value.fontWeight),
      ]),
    );
  const rows: (string | number)[][] = [];
  function scale(prefix: string, values: Record<string, number>, unit = "") {
    for (const [name, value] of Object.entries(values))
      rows.push([code(prefix + "." + name), value + unit]);
  }
  if (kind === "spacing" || kind === "radius") scale(kind, tokens[kind], " pt");
  if (kind === "control") {
    scale("control", tokens.control, " pt");
    scale("opacity", tokens.opacity);
  }
  if (kind === "motion") {
    scale("motion.duration", tokens.motion.duration, " s");
    for (const [name, v] of Object.entries(tokens.motion.spring))
      rows.push([code("motion.spring." + name), `${v.duration} s · ${v.dampingRatio}`]);
    rows.push(
      ...Object.entries(tokens.motion.easing).map(([name, curve]) => [code("motion.easing." + name), code(curve)]),
      [code("motion.pressedScale"), tokens.motion.pressedScale],
      [code("motion.pressedOpacity"), tokens.motion.pressedOpacity],
      [code("motion.highlightOpacity"), tokens.motion.highlightOpacity],
      [code("motion.enterOffset"), tokens.motion.enterOffset + " pt"],
    );
  }
  return table(["Token", "Value"], rows);
}
