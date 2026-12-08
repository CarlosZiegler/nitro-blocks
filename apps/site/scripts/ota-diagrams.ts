// The content build expands this MDX marker and supplies a prose equivalent for Markdown exports.
const marker = /<OtaDiagram name="([a-z-]+)" \/>/g;

type Translate = (text: string) => string;
type Diagram = (draw: ReturnType<typeof drawing>) => string;

function drawing(id: string, translate: Translate) {
  const escape = (text: string) =>
    translate(text)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll("{", "&#123;")
      .replaceAll("}", "&#125;");
  const rect = (x: number, y: number, w: number, h: number, tone = "node") =>
    `<rect className="${tone}" x="${x}" y="${y}" width="${w}" height="${h}" rx="6" />`;
  const label = (x: number, y: number, value: string, tone = "label", anchor = "start") =>
    `<text className="${tone}" x="${x}" y="${y}" textAnchor="${anchor}">${escape(value)}</text>`;
  const node = (x: number, y: number, w: number, title: string, detail: string, tone = "node") =>
    rect(x, y, w, 52, tone) +
    label(x + 12, y + 22, title) +
    label(x + 12, y + 39, detail, "detail");
  const path = (d: string, tone = "wire", arrow = true) => {
    const markerTone = tone === "return" ? "wire" : tone;
    return `<path className="${tone}" d="${d}"${arrow ? ` markerEnd="url(#${id}-arrow-${markerTone})"` : ""} />`;
  };
  return { escape, rect, label, node, path };
}

const figures = {
  lifecycle: {
    title: "Device update lifecycle",
    description:
      "The device stages a verified download, starts it as pending, and confirms it when JavaScript is ready and the first screen appears. Failed candidates are quarantined and the device returns to the last healthy or embedded bundle.",
    height: 194,
    draw: ({ node, path }) =>
      node(8, 10, 146, "Embedded", "Store bundle") +
      node(198, 10, 146, "Staged", "Verified download") +
      node(198, 74, 146, "Pending", "Fresh process") +
      node(8, 138, 146, "Quarantine", "Last healthy bundle") +
      node(198, 138, 146, "Confirmed", "Ready + first screen", "focus") +
      path("M154 36 H196") +
      path("M270 62 V72") +
      path("M270 126 V136", "accent-wire") +
      path("M198 100 H80 V136"),
  },
} satisfies Record<string, { title: string; description: string; height: number; draw: Diagram }>;

export function renderOtaDiagrams(body: string, translate: Translate, portable = false) {
  return body.replace(marker, (_, name: string) => {
    if (!Object.hasOwn(figures, name)) throw new Error(`Unknown OTA diagram: ${name}`);
    const { title, description, height, draw } = figures[name as keyof typeof figures];
    const id = `ota-${name}`;
    if (portable) return `**${translate(title)}.** ${translate(description)}`;
    const drawingTools = drawing(id, translate);
    const { escape } = drawingTools;
    const arrows = ["wire", "api", "accent-wire"]
      .map(
        (tone) =>
          `<marker id="${id}-arrow-${tone}" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path className="arrowhead ${tone}" d="M0 0 L8 4 L0 8 Z" /></marker>`,
      )
      .join("");
    return `<figure className="ota-figure"><svg role="img" aria-labelledby="${id}-title" aria-describedby="${id}-desc" viewBox="0 0 352 ${height}"><title id="${id}-title">${escape(title)}</title><desc id="${id}-desc">${escape(description)}</desc><defs>${arrows}</defs>${draw(drawingTools)}</svg></figure>`;
  });
}
