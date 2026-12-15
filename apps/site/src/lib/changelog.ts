import type { Language } from "./languages";

export const changelogPath = "/docs/changelog/";
export const changelogTitle = "Changelog";
export const changelogDescription =
  "Updates to Nitro Blocks, the example app, and the tools and guides that support them.";
export const changelogFeedLabel = "Subscribe via Atom";
export const atomContentType = "application/atom+xml";

export const changelogTags = {
  "new-component": "New component",
  improvement: "Improvement",
  fix: "Fix",
  performance: "Performance",
  breaking: "Breaking",
} as const;
export type ChangelogTag = keyof typeof changelogTags;

export const changelogFeed = (lang: Language) => `/feeds/changelog-${lang}.xml`;
