<!-- diagram-design-profile
name: Nitro Blocks documentation site
slug: nitroui-site
source-url: apps/site/src/styles/site.css
created: 2026-12-04
updated: 2026-12-04
notes: Derived from the site tokens for the infrastructure figures. Not stored in the skill install.
-->
# Style Guide

Derived [diagram-design](https://github.com/cathrynlavery/diagram-design) skin for the figures in
[`infra-diagrams.ts`](infra-diagrams.ts). It was taken from the site's own tokens in
[`src/styles/site.css`](../src/styles/site.css) with the skill's folder onboarding. The skill install
stays untouched. [`src/styles/infra-diagrams.css`](../src/styles/infra-diagrams.css) applies these
roles as `--dd-*` custom properties. Each one points at a site token, so the figures switch with
the site's `light-dark()` values and need no second dark file. diagram-design is MIT licensed,
Copyright (c) 2025 Cathryn Lavery; its notice is in [`THIRD-PARTY-NOTICES.md`](../../../THIRD-PARTY-NOTICES.md).

## Tokens

### Semantic roles

| Role | Site token | Light | Dark | Notes |
|---|---|---|---|---|
| `paper` | `--paper` | `#f9f9f9` | `#151515` | Figure background and label masks |
| `paper-2` | `--paper-2` | `#f1f1f1` | `#1d1d1d` | Not used; zones stay unfilled so masks match the page |
| `ink` | `--ink` | `#262626` | `#f9f9f9` | Node names, backend stroke |
| `ink-strong` | `--accent-soft-fg` | `#7d2a00` | `#ffd8c6` | Tag text on focal fills |
| `muted` | `--ink-2` | `#525252` | `#d1d1d1` | Detail lines, connectors, store stroke |
| `soft` | `--ink-3` | `#616161` | `#b4b4b4` | Eyebrows, dashed delivery boundary |
| `rule` | `--rule-2` | `#dedede` | `#393939` | Figure frame only |
| `rule-solid` | `--rule` | `#777777` | `#828282` | Zone outlines, hairline, external stroke |
| `accent` | `--accent` | `#e65316` | `#ff894f` | Focal stroke, at most two elements |
| `accent-tint` | `--accent-soft` | `#ffe1d1` | `#4e2c1c` | Focal fill |
| `link` | `--link` | `#aa3900` | `#ff9b69` | Not used: every connector here is HTTPS, so link colour would mark all of them |
| `blocked` | (figure-local) | `#b43a51` | `#f193a4` | Rejected route, same values as the OTA lifecycle figure's danger tone |

### Constraint checks

- `ink` on `paper`: 14.4:1 light, 17.3:1 dark.
- `muted` on `paper`: 7.4:1 light, 12.0:1 dark. `soft`: 5.9:1 light, 8.8:1 dark.
- Strokes on `paper`: `rule-solid` 4.3:1 / 4.8:1, `accent` 3.6:1 / 7.8:1, `blocked` 5.4:1 / 8.2:1.
- Tag text on focal fills: 7.7:1 light, 9.3:1 dark.
- Every stroke clears 3:1 against `paper` for the site's contrast audit (`scripts/check-contrast.mjs`).
  That is why zone outlines use `rule-solid` instead of the skill's 10% ink wash.
- One accent. The site is monochrome plus orange, so the skill's blue `link` role has no brand value.

## Typography

| Role | Family | Size | Weight | Usage |
|---|---|---|---|---|
| `title` | Inter (`--font-sans`) | site heading | 650 | The section heading and the figure caption carry the title; the SVG has no visible title |
| `node-name` | Inter (`--font-sans`) | 12px | 600 | Node names |
| `sublabel` | JetBrains Mono (`--font-mono`) | 9px | 400 | Paths, environment variables, identifiers |
| `eyebrow` | JetBrains Mono (`--font-mono`) | 8px | 500, tracked 0.14em, uppercase | Zone labels, ledger keys |
| `arrow-label` | JetBrains Mono (`--font-mono`) | 8px | 400, tracked 0.06em, uppercase | Connector labels |
| `callout` | — | — | — | Not used |
| detail line | Inter (`--font-sans`) | 10px | 400 | Translated node details, ledger and legend text (dense-annotation range) |
| type tag | JetBrains Mono (`--font-mono`) | 7px | 400, tracked 0.08em | In-box tags |

Brand fidelity: the families are the site's own, so they are exact rather than fallbacks. The
skill prefers Geist Mono and warns against JetBrains Mono as a blanket "dev" font. Here it is the
site's brand mono and it only sets technical values. The skill also keeps Instrument Serif for
titles; the site ships no serif and these figures have no in-SVG title, so none is loaded.

## Stroke, radius, spacing

Unchanged from the skill: strokes 0.8 / 1 / 1.2, node radius 6, zone radius 8, tag radius 2,
every coordinate on the 4px grid. The canvas is 680px wide, the width of the docs column, so the
figure draws 1:1 on desktop and scrolls inside its frame on a phone.

## Node type → treatment

| Type | Fill | Stroke |
|---|---|---|
| `focal` | `accent-tint` | `accent` |
| `backend` | `--card` (`#ffffff` / `#212121`) | `ink` |
| `store` | `ink` 5% over `--card` | `muted` |
| `external` | `ink` 3% over `paper` | `rule-solid` |
| `zone` | none | `rule-solid`, 0.8 |
| `boundary` (delivery only) | none | `soft`, dashed `4 4` |
| `blocked` route | — | `blocked`, dashed `4 3`, ends on a 2px stop bar |

## Localization

Node names, detail lines, eyebrows, connector labels, captions and the text alternative go through
the site catalogs in `content/translations/` like the rest of the docs. Identifiers in backticks
stay literal. Mask widths come from each translated string at build time using the skill's width
budget (0.60em sans, 0.62em mono). Check translated labels with the geometry verifier before
adding long strings to a 160px node.
