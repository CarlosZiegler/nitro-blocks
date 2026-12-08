type Translate = (text: string) => string;

export const escapeMdxAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("{", "&#123;")
    .replaceAll("}", "&#125;");

const width = 344;

function drawing(id: string, translate: Translate) {
  const label = (x: number, y: number, value: string, tone = "label", anchor = "start") => {
    const literal = /^`([^`]+)`$/.exec(value);
    const text = literal ? literal[1] : translate(value);
    return `<text className="${tone}${literal ? " code" : ""}" x="${x}" y="${y}" textAnchor="${anchor}">${escapeMdxAttribute(text)}</text>`;
  };
  const rect = (x: number, y: number, w: number, height: number, tone = "node") =>
    `<rect className="${tone}" x="${x}" y="${y}" width="${w}" height="${height}" rx="6" />`;
  const node = (x: number, y: number, w: number, name: string, detail: string, focus = false) =>
    rect(x, y, w, 52, focus ? "focus" : "node") +
    label(x + 12, y + 22, name) +
    label(x + 12, y + 39, detail, "detail");
  const path = (d: string, tone = "wire", arrow = true) =>
    `<path className="${tone}" d="${d}"${arrow ? ` markerEnd="url(#${id}-arrow)"` : ""} />`;
  const point = (x: number, y: number) => `<circle className="point" cx="${x}" cy="${y}" r="4" />`;
  return { label, rect, node, path, point };
}

type GuideDiagram = {
  title: string;
  description: string;
  height: number;
  draw: (tools: ReturnType<typeof drawing>) => string;
};

const guides = {
  "lists-and-grids": {
    title: "A recycled host can show another record",
    description:
      "As the viewport scrolls, a host that showed record A can be reused for record C, while state remains with the record keys in the data source.",
    height: 184,
    draw: ({ label, node, path, rect }) =>
      rect(8, 8, 144, 168, "zone") +
      rect(192, 8, 144, 168, "zone") +
      label(20, 30, "Before scroll", "tag") +
      label(204, 30, "After scroll", "tag") +
      path("M144 70 H164 Q172 70 172 78 V126 Q172 134 180 134 H200") +
      node(16, 44, 128, "Host 1", "Record A") +
      node(16, 108, 128, "Host 2", "Record B") +
      node(200, 44, 128, "Host 2", "Record B") +
      node(200, 108, 128, "Host 1", "Record C", true),
  },
  "motion-and-feel": {
    title: "Redirect a running spring",
    description:
      "When a second selection arrives while the Tabs indicator is springing toward B, it keeps its displayed position and springs toward C, as shown on a schematic position-over-time curve.",
    height: 212,
    draw: ({ label, path, point }) =>
      path("M40 172 V36 M40 172 H320", "wire", false) +
      path("M144 100 V172 M144 100 C164 68 208 48 296 48", "muted-wire", false) +
      path("M48 148 C96 148 116 138 144 100 C162 76 182 121 232 120 H296", "accent-wire", false) +
      point(144, 100) +
      label(40, 24, "Position", "tag") +
      label(320, 190, "Time", "tag", "end") +
      label(296, 40, "Target B", "detail", "end") +
      label(296, 110, "Target C", "detail", "end") +
      label(48, 139, "Start A", "detail") +
      label(144, 190, "Second selection", "tag", "middle"),
  },
  theming: {
    title: "From token sets to rendered parts",
    description:
      "Slate, Ember or custom token sets supply light and dark values to ThemeProvider, which selects a scheme and shares resolved tokens and preferences with kit parts.",
    height: 228,
    draw: ({ node, path }) =>
      path("M172 64 V88 M172 140 V164") +
      node(12, 12, 320, "Token sets", "Slate, Ember or custom overrides") +
      node(12, 88, 320, "`ThemeProvider`", "Select scheme and resolve preferences", true) +
      node(12, 164, 320, "Kit parts", "Read tokens for layout, color and motion"),
  },
} satisfies Record<string, GuideDiagram>;

export function renderGuideDiagram(name: string, translate: Translate) {
  if (!Object.hasOwn(guides, name)) throw new Error(`Unknown guide diagram: ${name}`);
  const { title, description, height, draw } = guides[name as keyof typeof guides];
  const id = `guide-${name}`;
  const localized = (text: string) => escapeMdxAttribute(translate(text));
  return `<Diagram id="${id}" title="${localized(title)}" description="${localized(description)}" width={${width}} height={${height}}>${draw(drawing(id, translate))}</Diagram>`;
}
