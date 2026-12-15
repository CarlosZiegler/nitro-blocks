// Infrastructure diagrams for the OTA and Nitro Cloud guides.
// The content build expands `<InfraDiagram name="…" />` into an inline SVG figure after
// localization, and into a prose list for the Markdown export and search index.
// Layout follows diagram-design by Cathryn Lavery (https://github.com/cathrynlavery/diagram-design,
// MIT, notice in THIRD-PARTY-NOTICES.md); colours and fonts come from the site tokens
// through `src/styles/infra-diagrams.css`. See `infra-diagrams.style-guide.md`.

const marker = /<InfraDiagram name="([a-z-]+)" \/>/g;

type Translate = (text: string) => string;

// Width budget from the skill: 0.60em per sans character, 0.62em per mono character.
const SANS_EM = 0.6;
const MONO_EM = 0.62;
const ceil4 = (value: number) => Math.ceil(value / 4) * 4;
const monoWidth = (text: string, size: number, tracking: number) =>
  [...text].length * (MONO_EM + tracking) * size;
const sansWidth = (text: string, size: number) => [...text].length * SANS_EM * size;

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("{", "&#123;")
    .replaceAll("}", "&#125;")
    .replaceAll('"', "&quot;");

const literal = (text: string) => /^`([^`]+)`$/.exec(text)?.[1];

type Tone = "focal" | "backend" | "store" | "external";
type Swatch = Tone | "boundary" | "wire" | "optional" | "blocked";
type Anchor = "start" | "middle" | "end";

function canvas(id: string, translate: Translate) {
  const layers = {
    zones: [] as string[],
    wires: [] as string[],
    labels: [] as string[],
    nodes: [] as string[],
    notes: [] as string[],
  };
  const word = (text: string) => literal(text) ?? translate(text);
  const caps = (text: string) => word(text).toUpperCase();

  // A zone groups nodes by trust boundary. `boundary` draws the dashed security edge.
  function zone(
    x: number,
    y: number,
    w: number,
    h: number,
    eyebrow: string,
    kind: "zone" | "boundary" = "zone",
    note?: string,
    inset = 12,
  ) {
    const text = caps(eyebrow);
    const width = ceil4(monoWidth(text, 8, 0.14) + 8);
    let out =
      `<rect className="infra-${kind}" x="${x}" y="${y}" width="${w}" height="${h}" rx="8" />` +
      `<rect className="infra-mask" x="${x + inset}" y="${y + 4}" width="${width}" height="12" rx="2" />` +
      `<text className="infra-eyebrow" x="${x + inset + 4}" y="${y + 13}">${escape(text)}</text>`;
    if (note) {
      const noteText = caps(note);
      const noteWidth = ceil4(monoWidth(noteText, 8, 0.14) + 8);
      out +=
        `<rect className="infra-mask" x="${x + w - 12 - noteWidth}" y="${y + 4}" width="${noteWidth}" height="12" rx="2" />` +
        `<text className="infra-eyebrow infra-note" x="${x + w - 16}" y="${y + 13}" textAnchor="end">${escape(noteText)}</text>`;
    }
    layers.zones.push(out);
  }

  // Type tag on top, name in sans 600, translated detail lines in sans, `code` lines in mono.
  // Heights: 76 for two lines, 88 for three.
  function node(
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    tone: Tone,
    tag: string,
    lines: string[],
  ) {
    const tagWidth = ceil4(monoWidth(tag, 7, 0.08) + 8);
    const body = lines
      .map((line, index) => {
        const code = literal(line);
        const className = code ? "infra-code" : "infra-detail";
        return `<text className="${className}" x="${x + 12}" y="${y + 51 + index * 13}">${escape(code ?? translate(line))}</text>`;
      })
      .join("");
    layers.nodes.push(
      `<g className="infra-node infra-${tone}" data-node="${escape(word(name))}">` +
        `<rect className="infra-node-mask" x="${x}" y="${y}" width="${w}" height="${h}" rx="6" />` +
        `<rect className="infra-box" x="${x}" y="${y}" width="${w}" height="${h}" rx="6" />` +
        `<rect className="infra-tag-box" x="${x + 12}" y="${y + 8}" width="${tagWidth}" height="12" rx="2" />` +
        `<text className="infra-tag" x="${x + 12 + tagWidth / 2}" y="${y + 17}" textAnchor="middle">${escape(tag)}</text>` +
        `<text className="infra-name" x="${x + 12}" y="${y + 36}">${escape(word(name))}</text>` +
        body +
        `</g>`,
    );
  }

  function wire(d: string, tone: "wire" | "accent" | "optional" = "wire") {
    layers.wires.push(
      `<path className="infra-${tone}" d="${d}" markerEnd="url(#${id}-arrow-${tone === "accent" ? "accent" : "wire"})" />`,
    );
  }

  // A forbidden route: dashed, no arrowhead, ends on a stop bar before the boundary.
  function blocked(x: number, y1: number, y2: number) {
    layers.wires.push(
      `<path className="infra-blocked" d="M${x} ${y1} V${y2}" />` +
        `<path className="infra-stop" d="M${x - 8} ${y2} H${x + 8}" />`,
    );
  }

  // Arrow label on an opaque mask. (x, y) is the mask's anchor point and top edge.
  function label(text: string, x: number, y: number, anchor: Anchor = "middle", tone = "") {
    const value = caps(text);
    const width = ceil4(monoWidth(value, 8, 0.06) + 8);
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
    layers.labels.push(
      `<rect className="infra-mask" x="${left}" y="${y}" width="${width}" height="12" rx="2" />` +
        `<text className="infra-label${tone ? " infra-label-" + tone : ""}" x="${left + width / 2}" y="${y + 9}" textAnchor="middle">${escape(value)}</text>`,
    );
  }

  // Wrap translated prose into lines that fit `width` at 10px sans.
  function wrap(text: string, width: number) {
    const lines: string[] = [];
    let line = "";
    for (const piece of text.split(" ")) {
      const next = line ? line + " " + piece : piece;
      if (line && sansWidth(next, 10) > width) {
        lines.push(line);
        line = piece;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  // The trust ledger: what the signature covers and what delivery controls.
  function ledger(x: number, y: number, rows: Array<[string, string]>) {
    let top = y;
    for (const [eyebrow, text] of rows) {
      const lines = wrap(translate(text), 600 - 112);
      layers.notes.push(
        `<text className="infra-eyebrow infra-ledger-key" x="${x}" y="${top + 10}">${escape(caps(eyebrow))}</text>` +
          lines
            .map(
              (line, index) =>
                `<text className="infra-detail" x="${x + 112}" y="${top + 10 + index * 14}">${escape(line)}</text>`,
            )
            .join(""),
      );
      top += Math.max(1, lines.length) * 14 + 8;
    }
    return top;
  }

  // Horizontal legend strip below a hairline, wrapping onto a second row when needed.
  function legend(x: number, y: number, width: number, items: Array<[Swatch, string]>) {
    const heading = caps("Legend");
    let out =
      `<path className="infra-hairline" d="M${x} ${y} H${x + width}" />` +
      `<text className="infra-eyebrow" x="${x}" y="${y + 24}">${escape(heading)}</text>`;
    let cursor = x + ceil4(monoWidth(heading, 8, 0.14)) + 16;
    let row = y + 16;
    for (const [swatch, text] of items) {
      const value = translate(text);
      const span = 28 + ceil4(sansWidth(value, 10)) + 20;
      if (cursor + span > x + width) {
        cursor = x + ceil4(monoWidth(heading, 8, 0.14)) + 16;
        row += 20;
      }
      const sx = cursor;
      const cy = row + 5;
      out +=
        swatch === "wire" || swatch === "optional"
          ? `<path className="infra-${swatch}" d="M${sx} ${cy} H${sx + 18}" markerEnd="url(#${id}-arrow-wire)" />`
          : swatch === "blocked"
            ? `<path className="infra-blocked" d="M${sx} ${cy} H${sx + 16}" /><path className="infra-stop" d="M${sx + 18} ${cy - 6} V${cy + 6}" />`
            : swatch === "boundary"
              ? `<rect className="infra-boundary" x="${sx}" y="${row}" width="20" height="10" rx="2" />`
              : `<g className="infra-${swatch}"><rect className="infra-box" x="${sx}" y="${row}" width="20" height="10" rx="2" /></g>`;
      out += `<text className="infra-legend" x="${sx + 28}" y="${row + 9}">${escape(value)}</text>`;
      cursor += span;
    }
    layers.notes.push(out);
    return row + 10;
  }

  const markers = (["wire", "accent"] as const)
    .map(
      (tone) =>
        `<marker id="${id}-arrow-${tone}" viewBox="0 0 8 6" refX="7" refY="3" markerWidth="8" markerHeight="6" orient="auto"><path className="infra-head infra-head-${tone}" d="M0 0 L8 3 L0 6 Z" /></marker>`,
    )
    .join("");
  const svg = () =>
    `<defs>${markers}</defs>${layers.zones.join("")}${layers.wires.join("")}${layers.labels.join("")}${layers.nodes.join("")}${layers.notes.join("")}`;
  return { zone, node, wire, blocked, label, ledger, legend, svg };
}

type Figure = {
  title: string;
  description: string;
  caption: string;
  // A text alternative: one sentence per box or route, in reading order.
  outline: string[];
  draw: (tools: ReturnType<typeof canvas>) => number;
};

const W = 680;

// Columns on the 4px grid: 40px margin, 12px zone padding, 160px nodes, 48px gaps.
const C1 = 52;
const C2 = 260;
const C3 = 468;

const figures: Record<string, Figure> = {
  ota: {
    title: "Self-hosted OTA infrastructure",
    description:
      "nitro-ship signs each release on the publisher’s Mac, one Worker and one R2 bucket in your Cloudflare account deliver it, and nitro-blocks-ota on the device verifies the signature before it stages the bytecode.",
    caption:
      "The update server runs in your own Cloudflare account: one Worker and one R2 bucket. The signature, not the server, decides what a device accepts.",
    outline: [
      "On the publisher’s Mac, `nitro-ship` builds the Hermes bytecode (HBC) and signs the manifest with the Ed25519 seed from the Keychain.",
      "`nitro-ship` uploads the bytecode and the signed envelope to the Worker’s admin API with the admin token, then promotes the release.",
      "At promotion the Worker verifies the signature against `TRUSTED_PUBLIC_KEYS` and writes the channel with a conditional (if-match) write.",
      "One R2 bucket stores the bytecode by SHA-256, the signed envelopes and the channel history.",
      "The device asks the Worker over HTTPS with the app ID, platform, channel, runtime fingerprint and install ID. The Worker picks the newest release whose rollout includes the install’s bucket from 0 to 99.",
      "`nitro-blocks-ota` verifies the envelope with the public keys pinned in the store binary and checks the SHA-256 of the bytecode before it stages the update.",
      "Bytes altered in the Worker or R2 fail that check and are rejected. If an update fails to launch, the app falls back to the last healthy or the embedded bundle.",
      "The signature covers the manifest: app, platform, channel, fingerprint, sequence, expiry and the bytecode’s SHA-256 and size. The rollout percentage and which signed releases are offered live in the channel state, outside the signature.",
    ],
    draw: ({ zone, node, wire, blocked, label, ledger, legend }) => {
      zone(40, 40, 392, 124, "Publisher Mac");
      zone(40, 204, 600, 136, "Your Cloudflare account", "boundary", "Delivery only", 104);
      zone(248, 380, 392, 136, "Device");

      wire("M260 110 H212");
      wire("M132 148 V236");
      label("Admin token", 140, 178, "start");
      wire("M212 280 H260");
      wire("M420 280 H468");
      wire("M576 324 V412");
      label("HTTPS", 584, 354, "start");
      blocked(520, 324, 372);
      label("Tampered", 512, 348, "end", "blocked");
      wire("M388 440 H468");
      label("Keys", 428, 422);
      wire("M468 472 H388");
      label("Fallback", 428, 478);

      node("`nitro-ship`", C1, 72, 160, 76, "focal", "CLI", ["Builds HBC", "Signs the manifest"]);
      node("Keychain", C2, 72, 160, 76, "store", "MAC", ["Ed25519 signing seed", "Admin token"]);
      node("Admin API", C1, 236, 160, 88, "backend", "WORKER", [
        "Verifies the signature",
        "`TRUSTED_PUBLIC_KEYS`",
        "If-match channel write",
      ]);
      node("R2 bucket", C2, 236, 160, 88, "store", "R2", [
        "`blobs/<sha256>`",
        "`envelopes/…/<id>`",
        "`channels/…/<channel>`",
      ]);
      node("Public API", C3, 236, 160, 88, "backend", "WORKER", [
        "`GET …/latest`",
        "Rollout bucket 0–99",
        "`GET /v1/blobs/<sha256>`",
      ]);
      node("Store binary", C2, 412, 128, 88, "store", "APP", ["Pinned keys", "Embedded bundle"]);
      node("`nitro-blocks-ota`", C3, 412, 160, 88, "focal", "SDK", [
        "Checks over HTTPS",
        "`fingerprint, install`",
        "Verifies, then stages",
      ]);

      const end = ledger(40, 544, [
        [
          "Signed",
          "App, platform, channel, fingerprint, sequence, expiry, and the bytecode’s SHA-256 and size.",
        ],
        [
          "Not signed",
          "Rollout percentage, which signed releases are offered, and whether anything is served.",
        ],
      ]);
      return legend(40, end + 8, 600, [
        ["focal", "Signs or verifies"],
        ["backend", "Worker route"],
        ["store", "Data store"],
        ["boundary", "Controls delivery, not integrity"],
        ["blocked", "Rejected on the device"],
      ]);
    },
  },
  "nitro-cloud": {
    title: "Nitro Cloud infrastructure",
    description:
      "nitro-ship reports and source maps and nitro-blocks-observe launch and crash events reach one Nitro Cloud Worker in your Cloudflare account, which symbolicates JavaScript frames when the matching source map was uploaded and stores records in D1 and source maps, plus opt-in artifacts, in a private R2 bucket.",
    caption:
      "Nitro Cloud runs in your own Cloudflare account: one Worker, one D1 database and one private R2 bucket. Apps keep talking to the update server directly.",
    outline: [
      "`nitro-ship` sends build, submission and update reports with the project API token. Reports that cannot be delivered wait in `.nitro-ship/cloud-outbox` for the next run.",
      "When Cloud reporting is on, `nitro-ship` also tries to upload a source map for each build and OTA update, which the Worker stores in the private R2 bucket. A map the bundler did not keep, an invalid or oversized map, or one the Cloud refuses is skipped with a warning, and one that cannot reach the Cloud waits in the outbox for the next run, so a crash can arrive without a map.",
      "`nitro-blocks-observe` sends launch, update and crash events from the native host with the app’s public ingest key, from a local queue of at most 1 MiB.",
      "iOS reads `MetricKit` on the next launch, Android reads `ApplicationExitInfo` and a chained uncaught-exception handler, and a JavaScript handler installed before `registerApp` captures uncaught and `captureError` throws.",
      "Your team opens the dashboard in a browser and signs in with GitHub. `ADMIN_GITHUB_IDS` lists the numeric IDs of the administrators.",
      "One Worker serves the TanStack Start dashboard and the API. Ingest checks the ingest key for each app and platform and applies four rate limiters.",
      "On ingest, the Worker looks up the source map of the crashed bundle in R2. When a usable map is there, it decodes it once per batch and symbolicates the JavaScript frames; otherwise the frames keep their bytecode offsets. Either way it groups the crash before inserting it.",
      "The Worker stores only `HMAC-SHA256(INSTALL_HASH_SALT, appId:installId.toLowerCase())`, never the raw install ID.",
      "D1 holds builds, updates, sessions, events, daily metrics, crashes, crash groups and source maps.",
      "Source maps always go to the private R2 bucket under `sourcemaps/<appId>/<sha256>.json`. Only with `uploadArtifacts` does the same bucket also keep IPA and AAB files up to 95 MB behind 24-hour download links.",
      "Every 15 minutes a cron trigger reads channel state with `OTA_ADMIN_TOKEN` from the OTA server set for each app. That update server is reached by URL and does not have to run in the Nitro Cloud account.",
      "For EU data residency, create the D1 database and the R2 bucket with an EU jurisdiction.",
    ],
    draw: ({ zone, node, wire, label, legend }) => {
      zone(40, 164, 600, 280, "Your Cloudflare account", "zone", "Optional EU jurisdiction");

      wire("M132 116 V124 Q132 132 140 132 H252 Q260 132 260 140 V196");
      label("Reports", 252, 138, "end");
      wire("M340 116 V196");
      label("Events", 348, 138, "start");
      wire("M548 116 V124 Q548 132 540 132 H428 Q420 132 420 140 V196");
      label("HTTPS", 428, 138, "start");
      wire("M132 284 V340");
      wire("M312 284 V340");
      label("Source maps", 304, 306, "end");
      wire("M368 284 V340", "optional");
      label("Artifacts", 376, 306, "start");
      wire("M460 284 V292 Q460 300 468 300 H540 Q548 300 548 308 V484", "optional");
      label("Cron 15 min", 556, 384, "start");

      node("`nitro-ship`", C1, 40, 160, 76, "backend", "CLI", [
        "Reports and source maps",
        "Outbox for retries",
      ]);
      node("`nitro-blocks-observe`", C2, 40, 160, 76, "backend", "SDK", [
        "Launch and crash events",
        "Public ingest key",
      ]);
      node("Your team", C3, 40, 160, 76, "external", "WEB", [
        "Signs in with GitHub",
        "`ADMIN_GITHUB_IDS`",
      ]);
      node("Nitro Cloud Worker", C1, 196, 448, 88, "focal", "WORKER", [
        "Dashboard, API and ingest",
        "Symbolicates JavaScript crashes",
        "`HMAC-SHA256(INSTALL_HASH_SALT, appId:installId.toLowerCase())`",
      ]);
      node("D1 database", C1, 340, 160, 88, "store", "D1", [
        "`builds · updates`",
        "`sessions · events`",
        "`crashes · groups`",
      ]);
      node("R2 bucket", C2, 340, 160, 88, "store", "R2", [
        "Private bucket",
        "Source maps",
        "Artifacts, opt-in",
      ]);
      node("Update server", C3, 484, 160, 76, "external", "WORKER", [
        "Each app’s OTA server",
        "`OTA_ADMIN_TOKEN`",
      ]);

      return legend(40, 584, 600, [
        ["focal", "Nitro Cloud"],
        ["backend", "Producer"],
        ["store", "Data store"],
        ["external", "Outside Nitro Cloud"],
        ["optional", "Optional or scheduled"],
      ]);
    },
  },
  "nitro-cloud-crashes": {
    title: "Crash reporting and source maps",
    description:
      "nitro-blocks-observe queues launch and crash events from MetricKit, ApplicationExitInfo and the JavaScript handler on the device; the Nitro Cloud Worker fetches the bundle’s source map from R2 when one was uploaded, symbolicates the JavaScript frames and writes crashes and groups in D1.",
    caption:
      "The symbolication path is inside the Worker. With Cloud reporting on, nitro-ship tries to upload a source map for each build or OTA update; a crash whose bundle has no usable map is shown with bytecode offsets.",
    outline: [
      "When Cloud reporting is on, `nitro-ship` uploads the source map of each build and OTA update to `PUT /v1/projects/{projectId}/sourcemaps/{bundleSha256}`. The upload is best effort: a map the bundler did not keep, an invalid or oversized map, or one the Cloud refuses is skipped with a warning, and a map that cannot reach the Cloud waits in the outbox for the next run. The release goes on either way.",
      "The Worker stores the JSON map in the private R2 bucket under `sourcemaps/<appId>/<sha256>.json` and records its size and digest in the `source_maps` table.",
      "On the device, three sources feed the queue: iOS reads `MetricKit` on the next launch, Android reads `ApplicationExitInfo` and a chained uncaught-exception handler, and a JavaScript handler records uncaught, timer, promise and `captureError` throws.",
      "Each crash belongs to the session that crashed. It counts toward the app version, build and OTA update or embedded bundle that was running, even after a rollback.",
      "`nitro-blocks-observe` queues the crash with the other launch events in a local queue of at most 1 MiB, excluded from backup, and sends it on the next upload.",
      "The Worker enforces four rate limits, validates the schema and the time window and enters one D1 transaction for the batch.",
      "For a batch’s crashes, the Worker fetches the source map of the crashed bundle from R2 by `app_id` and bundle SHA-256, if one is stored, at most twice per batch, decodes it once and keeps a few maps in the isolate.",
      "The Worker symbolicates JavaScript frames to TypeScript files, lines and functions, groups the crash by kind, exception type and top in-app frames, and scrubs messages a second time.",
      "The crash is inserted into `crashes` and its group updated in `crash_groups`; counts advance only for a row this batch inserted, so a retried batch never double-counts.",
      "A crash whose bundle has no usable map, because the upload was skipped, failed or has not reached the Cloud yet, is stored and shown with bytecode offsets. Uploading the map later does not reprocess stored crashes: only crashes received after the upload are symbolicated, and they can form a different group from the earlier ones.",
    ],
    draw: ({ zone, node, wire, label, legend }) => {
      zone(40, 164, 496, 136, "Device");
      zone(40, 348, 600, 252, "Your Cloudflare account", "boundary");

      wire("M548 116 V396 Q548 404 540 404 H500");
      label("Put map", 556, 248, "start");
      wire("M212 240 H364");
      label("Queue", 288, 222);
      wire("M444 284 V380");
      label("Ingest", 452, 326, "start");
      wire("M200 468 V496");
      label("Lookup", 208, 476, "start");
      wire("M500 444 H540 Q548 444 548 452 V496");
      label("Insert", 556, 466, "start");

      node("`nitro-ship`", C3, 40, 160, 76, "backend", "CLI", [
        "Source map upload",
        "Best effort per release",
      ]);
      node("Crash sources", C1, 196, 160, 88, "external", "DEVICE", [
        "MetricKit on iOS",
        "AEI on Android",
        "JS error handler",
      ]);
      node("`nitro-blocks-observe`", 364, 196, 160, 88, "backend", "SDK", [
        "Queues with launches",
        "At most 1 MiB",
        "Batches on upload",
      ]);
      node("Nitro Cloud Worker", 180, 380, 320, 88, "focal", "WORKER", [
        "Fetches map per batch",
        "Decodes and symbolicates",
        "Groups and scrubs",
      ]);
      node("Source maps", C1, 496, 160, 76, "store", "R2", [
        "Private bucket",
        "`sourcemaps/<sha>`",
      ]);
      node("Crash tables", C3, 496, 160, 76, "store", "D1", ["`crashes`", "`crash_groups`"]);

      return legend(40, 620, 600, [
        ["focal", "Symbolicates"],
        ["backend", "Producer"],
        ["store", "Data store"],
        ["external", "On the device"],
        ["boundary", "Your Cloudflare account"],
      ]);
    },
  },
};

const codeHtml = (text: string) =>
  text
    .split(/(`[^`]+`)/)
    .map((part) => {
      const code = literal(part);
      return code ? `<code>${escape(code)}</code>` : escape(part);
    })
    .join("");

export function renderInfraDiagrams(body: string, translate: Translate, portable = false) {
  return body.replace(marker, (_, name: string) => {
    if (!Object.hasOwn(figures, name)) throw new Error(`Unknown infrastructure diagram: ${name}`);
    const figure = figures[name];
    const title = translate(figure.title);
    const description = translate(figure.description);
    const caption = translate(figure.caption);
    const outline = figure.outline.map((line) => translate(line));
    if (portable)
      return `**${title}.** ${caption}\n\n${outline.map((line) => "- " + line).join("\n")}`;
    const id = `infra-${name}`;
    const tools = canvas(id, translate);
    const height = ceil4(figure.draw(tools) + 24);
    return (
      `<figure className="infra-figure">` +
      `<div className="infra-scroll" tabIndex={0} role="group" aria-label="${escape(title)}">` +
      `<svg role="img" aria-labelledby="${id}-title ${id}-desc" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" style={{ minWidth: ${W} }}>` +
      `<title id="${id}-title">${escape(title)}</title><desc id="${id}-desc">${escape(description)}</desc>` +
      tools.svg() +
      `</svg></div>` +
      `<figcaption>${escape(caption)}</figcaption>` +
      `<details className="infra-text"><summary>${escape(translate("Diagram as text"))}</summary>` +
      `<ul>${outline.map((line) => `<li>${codeHtml(line)}</li>`).join("")}</ul></details>` +
      `</figure>`
    );
  });
}
