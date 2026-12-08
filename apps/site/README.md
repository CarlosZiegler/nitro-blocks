# Documentation site

## Guide visuals

Write guides in `content/docs/` in English. Add new sentences, titles, captions,
alt text, diagram labels and descriptions to the `de`, `fr` and `pt-br` catalogs
in `content/translations/`. The build translates those strings and localizes
internal card links. It expands the components into text, links, lists and images
for the copyable Markdown and search index.

| Component | MDX usage |
| --- | --- |
| `Steps` | Wrap a Markdown ordered list in `<Steps>` with blank lines around the list. |
| `Callout` | Wrap Markdown in `<Callout kind="note">`. Use `tip`, `warning` or `danger` for stronger intent. |
| `CardGrid`, `LinkCard` | Wrap one-line `<LinkCard href="/docs/installation/" icon="package" title="Installation" description="Install the kit and run your first screen." />` entries in `<CardGrid>`. Use the icon keys from `GuideVisuals.tsx`. |
| `Figure` | Use a one-line `<Figure shot="slider" alt="…" caption="…" />` for a light/dark WebP pair in `public/shots/`. Use `shot="glass-surface:glass"` to show a specific appearance. Use `<Figure clip="tabs" caption="…" />` for a short silent clip. |
| `PlatformBadges` | Add one line with `<PlatformBadges ios="Simulator verified" android="Compile only" />`. Omit a platform when the note concerns only the other one. |
| `CompareTable` | Wrap a Markdown table in `<CompareTable>`, with blank lines around the table. Use `**✓**`, `**◐**` or `**✗**` followed by text that states the support level. |
| `FileTree` | Wrap a nested Markdown list in `<FileTree>` with blank lines around the list. Use inline code for each path. |
| `Diagram` | Use `<Diagram name="lists-and-grids" />` on its own line. Add new figures to `scripts/guide-diagrams.ts` with a localized SVG title and a description that explains the full mechanism. |
| `InfraDiagram` | Use `<InfraDiagram name="ota" />` on its own line for a full-width infrastructure figure with a caption and a text alternative. Figures live in `scripts/infra-diagrams.ts` and follow the derived [diagram-design skin](scripts/infra-diagrams.style-guide.md). |

The diagram style uses the site's `--paper`, `--card`, `--rule`, `--ink` and
`--accent` tokens with its Inter and monospace fonts. Use the same compact
rounded nodes, orthogonal connectors and restrained highlight as the OTA diagrams.
Keep figures to nine nodes or fewer and check localized labels at 390 px.
`Diagram` supplies the SVG view box, accessible name and description, arrow
marker and keyboard-scrollable frame.

Reuse example app media from `public/shots/` and `public/videos/`. `Figure` reads
intrinsic sizes at build time and lazy-loads images. Keep screenshot pairs at the
same dimensions. Use a matching `.jpg` poster and a silent `.mp4` smaller than
1 MB for a clip. Clips play inline and loop after the reader starts playback.
Use a dedicated simulator for new captures.

## Add a changelog entry

Create one Markdown or MDX file in [`content/changelog/`](content/changelog/) per
change. The lowercase kebab-case filename becomes the entry's permalink, such
as `/docs/changelog/#faster-chart-updates`. Keep the filename stable after
publication. The `month-` prefix is reserved for month headings.

~~~md
---
date: 2026-12-03
title: Faster chart updates
tags: [performance]
families: [line-chart, live-line]
summary: Explain what changed and why it matters in one or two sentences.
---

```ts
// Show the smallest example of the change.
```

[Read the chart guide](/docs/charts/)
~~~

Use the merge date in `YYYY-MM-DD` format or include an ISO timestamp with
seconds and a timezone to preserve the order of multiple merges on the same
day. The site groups entries by UTC month and sorts newest first. Tag values
are `new-component`, `improvement`, `fix`, `performance`, and `breaking`. Use
catalog slugs for `families`, or `[]` for guides and tools without a component
family. Include a short code example when the change adds or changes a public API. Link to the relevant guide.
Use Markdown prose and links in the body. The filename and title supply the
permalink and heading. The checker validates literal `nitro-ship` arguments in
shell fences with the CLI parser, including commands split with a backslash.

Add the English title, summary, and each prose paragraph or Markdown link as
keys in each of [the German, French, and Brazilian Portuguese catalogs](content/translations/).
Translate link text while keeping the original destination. The pipeline
localizes internal guide URLs and keeps snippets and permalinks identical across
languages. The build generates the changelog page and its linked Atom feed in
each locale.

Run these from the repository root before opening a PR.

```sh
pnpm --filter site check:changelog
pnpm --filter site check:community
pnpm --filter site build
python3 apps/site/scripts/check-i18n.py
python3 apps/site/scripts/check-links.py
```

`check:community` checks that each community entry is a plain link: a handle-free URL, a platform and a date, with no names or quoted text.
