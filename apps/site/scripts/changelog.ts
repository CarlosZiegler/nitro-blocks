import { readFileSync, readdirSync } from "node:fs";
import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";
import { parse } from "yaml";
import { parseCliArgs } from "../../../packages/nitro-blocks-ship/src/core/args";
import { changelogMetaMarkup } from "../src/components/ChangelogMeta";
import { findFamily } from "../src/data/catalog";
import {
  changelogDescription,
  changelogFeed,
  changelogFeedLabel,
  changelogPath,
  changelogTags,
  changelogTitle,
  type ChangelogTag,
} from "../src/lib/changelog";
import { languageTag, origin, pathFor, type Language } from "../src/lib/languages";
import { localizeMarkdown } from "./markdown";

type Entry = {
  slug: string;
  date: string;
  title: string;
  tags: ChangelogTag[];
  families: string[];
  summary: string;
  body: string;
};

const datePattern =
  /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;
const fields = ["date", "title", "tags", "families", "summary"];
const nonemptyText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && !/[\r\n]/.test(value);
const stringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonemptyText) && new Set(value).size === value.length;
const validTag = (tag: string): tag is ChangelogTag => Object.hasOwn(changelogTags, tag);

type MarkdownNode = {
  type: string;
  lang?: string | null;
  value?: string;
  children?: MarkdownNode[];
};

function validateMarkdown(node: MarkdownNode) {
  if (node.type === "heading")
    throw new Error("Entry headings come from the title; use paragraphs in the body");
  if (
    node.type === "html" ||
    (node.type === "text" &&
      /(^|\n)\s*<|<\/?[A-Za-z][\w.:/-]*(?=[\s/>])|<\/?\s*>/.test(node.value!))
  )
    throw new Error("Use Markdown links and images instead of raw HTML or JSX");
  if (node.type === "code" && /^(sh|bash|shell|zsh)$/.test(node.lang ?? "")) {
    const lines = node.value!.replace(/\\\r?\n/g, "").split(/\r?\n/);
    for (const line of lines) {
      const command = line.trim().match(/^(?:pnpm exec\s+|bun run\s+|bunx\s+|npx\s+)?nitro-ship(?:\s+(.*))?$/);
      if (!command) continue;
      const args = command[1] ?? "";
      // Check literal invocations only. Shell substitutions and operators need context.
      if (/^[\w./=:\-\s]*$/.test(args)) parseCliArgs(args.split(/\s+/).filter(Boolean));
    }
  }
  node.children?.forEach(validateMarkdown);
}

export function readChangelog() {
  const directory = new URL("../content/changelog/", import.meta.url);
  const files = readdirSync(directory)
    .filter((file) => /\.mdx?$/.test(file))
    .sort();
  if (!files.length) throw new Error("No entries in content/changelog");

  const entries: Entry[] = [];
  const errors: string[] = [];
  const slugs = new Set<string>();
  for (const file of files) {
    try {
      const slug = file.replace(/\.mdx?$/, "");
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.startsWith("month-"))
        throw new Error("Use a lowercase kebab-case filename outside the reserved month- prefix");
      if (slugs.has(slug)) throw new Error(`Duplicate entry permalink #${slug}`);
      slugs.add(slug);

      const source = readFileSync(new URL(file, directory), "utf8");
      const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/);
      if (!match) throw new Error("Missing YAML frontmatter");
      const meta = parse(match[1]);
      if (
        !meta ||
        typeof meta !== "object" ||
        Object.keys(meta).some((key) => !fields.includes(key))
      )
        throw new Error(`Expected frontmatter fields: ${fields.join(", ")}`);

      const { date, title, tags, families, summary } = meta as Record<string, unknown>;
      if (
        typeof date !== "string" ||
        !datePattern.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date.slice(0, 10)).toISOString().slice(0, 10) !== date.slice(0, 10)
      )
        throw new Error(
          "date must be a real YYYY-MM-DD or an ISO timestamp with seconds and timezone",
        );
      if (!nonemptyText(title) || !nonemptyText(summary))
        throw new Error("title and summary must be nonempty single-line strings");
      if (!stringList(tags) || !tags.length || !tags.every(validTag))
        throw new Error(
          `tags must be a nonempty list of unique values: ${Object.keys(changelogTags).join(", ")}`,
        );
      if (!stringList(families) || !families.every(findFamily))
        throw new Error("families must be a list of unique component slugs from the kit catalog");
      const body = match[2].trim();
      if (!body) throw new Error("Write a short entry body with details or links");
      if (/^[<#>\-*]|^```/.test(summary.trim()))
        throw new Error("Write the summary as a paragraph with optional inline Markdown");
      validateMarkdown(fromMarkdown(summary.trim()));
      validateMarkdown(fromMarkdown(body));
      entries.push({
        slug,
        date,
        title: title.trim(),
        tags,
        families,
        summary: summary.trim(),
        body,
      });
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return entries.sort(
    (a, b) => Date.parse(b.date) - Date.parse(a.date) || a.slug.localeCompare(b.slug, "en"),
  );
}

const xml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const feedText = (value: string) => xml(toString(fromMarkdown(value)));

export function localizeChangelog(
  entries: Entry[],
  lang: Language,
  translate: (text: string) => string,
) {
  const title = translate(changelogTitle);
  const description = translate(changelogDescription);
  const href = origin + pathFor(lang, changelogPath);
  const feedUrl = origin + changelogFeed(lang);
  const months = new Map<string, { body: string; markdown: string }[]>();
  const feedEntries = [];
  const dateOptions = { timeZone: "UTC" } as const;
  const dateFormat = new Intl.DateTimeFormat(languageTag(lang), {
    ...dateOptions,
    dateStyle: "long",
  });
  const monthFormat = new Intl.DateTimeFormat(languageTag(lang), {
    ...dateOptions,
    month: "long",
    year: "numeric",
  });
  const tagsLabel = translate("Tags");
  const componentsLabel = translate("Components");
  for (const entry of entries) {
    const { slug, date, tags, families } = entry;
    const timestamp = new Date(date);
    const updated = timestamp.toISOString();
    const month = updated.slice(0, 7);
    const heading = localizeMarkdown(`### ${entry.title} [#${slug}]`, translate, lang);
    const content = localizeMarkdown(entry.summary + "\n\n" + entry.body, translate, lang);
    const labels = tags.map((tag) => translate(changelogTags[tag]));
    const familyLinks = families.map((family) => ({
      name: findFamily(family)!.name,
      url: pathFor(lang, "/docs/components/" + family + "/"),
    }));
    const dateLabel = dateFormat.format(timestamp);
    const details = [
      dateLabel,
      ...labels,
      ...familyLinks.map(({ name, url }) => `[${name}](${url})`),
    ].join(" · ");
    const meta = changelogMetaMarkup({
      date,
      dateLabel,
      tagsLabel,
      tags: labels,
      componentsLabel,
      familyLinks,
    });
    const group = months.get(month) ?? [];
    group.push({
      body: `<article className="changelog-entry" aria-labelledby="${slug}">\n\n${heading}\n\n${meta}\n\n${content}\n\n</article>`,
      markdown: [heading, details, content].join("\n\n"),
    });
    months.set(month, group);

    const permalink = xml(href + "#" + slug);
    const categories = tags
      .map((tag, index) => `<category term="${tag}" label="${xml(labels[index])}"/>`)
      .join("");
    feedEntries.push(
      `<entry><title>${feedText(translate(entry.title))}</title><id>${permalink}</id>` +
        `<link rel="alternate" type="text/html" href="${permalink}"/><published>${updated}</published><updated>${updated}</updated>` +
        `<summary type="text">${feedText(translate(entry.summary))}</summary>${categories}</entry>`,
    );
  }
  const subscribe = `[${translate(changelogFeedLabel)}](${changelogFeed(lang)})`;
  const monthSections = [...months].map(([month, group]) => {
    const id = "month-" + month;
    const heading = `## ${monthFormat.format(new Date(month + "-01"))} [#${id}]`;
    return {
      body: `<section className="changelog-month" aria-labelledby="${id}">\n\n${heading}\n\n${group.map((entry) => entry.body).join("\n\n")}\n\n</section>`,
      markdown: [heading, ...group.map((entry) => entry.markdown)].join("\n\n"),
    };
  });

  return {
    title,
    description,
    body: monthSections.map((month) => month.body).join("\n\n"),
    markdown: [subscribe, ...monthSections.map((month) => month.markdown)].join("\n\n"),
    feed:
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${languageTag(lang)}">`,
        `<title>Nitro Blocks · ${xml(title)}</title><subtitle>${xml(description)}</subtitle>`,
        `<id>${xml(href)}</id><link rel="alternate" type="text/html" href="${xml(href)}"/><link rel="self" type="application/atom+xml" href="${xml(feedUrl)}"/>`,
        `<updated>${new Date(entries[0].date).toISOString()}</updated><author><name>Nitro Blocks</name></author>`,
        ...feedEntries,
        "</feed>",
      ].join("\n") + "\n",
  };
}
