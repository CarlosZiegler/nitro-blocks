import { copyOverlay } from "./overlay";
import { createSearchIndex } from "../src/lib/search-index";
import { translator } from "./translate";
import { renderOtaDiagrams } from "./ota-diagrams";
import { renderInfraDiagrams } from "./infra-diagrams";
import { portableMarkdown } from "./portable-markdown";
import { highlight } from "./highlight";
import { sample, shipSamples } from "../src/lib/samples";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { insertMultiple, save } from "@orama/orama";
import { catalog } from "../src/data/catalog";
import { clip, shots } from "./media";
import { languages, origin, pathFor } from "../src/lib/languages";
import { tokenTable } from "./tables";
import { familyDocument } from "./family";
import { foldableGuide, install, installationGuide } from "./installation";
import { localizeMarkdown } from "./markdown";
import { iconGallery } from "./icons";
import { localizeChangelog, readChangelog } from "./changelog";
import { docRedirects } from "../src/lib/redirects";
import { kitRepositoryUrl } from "../src/lib/site";
import { changelogFeed } from "../src/lib/changelog";

const write = (file: string, value: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, value);
};
const json = (file: string, value: unknown) => write(file, JSON.stringify(value) + "\n");
// Refresh legacy assets even when the optional compat directory was removed.
copyOverlay("compat", "public");
for (const directory of [".generated/docs", "public/markdown"]) {
  rmSync(directory, { recursive: true, force: true });
}
json(".generated/landing-code.json", {
  [sample]: highlight(sample, "tsx"),
  ...Object.fromEntries(Object.values(shipSamples).map((code) => [code, highlight(code, "bash")])),
});
const icons = iconGallery();
json(".generated/icons.json", icons);
type Page = {
  sourcePath: string;
  slug: string;
  title: string;
  description: string;
  body: string;
  markdown?: string;
};
const pages: Page[] = readdirSync("content/docs")
  .filter((f) => f.endsWith(".mdx"))
  .sort()
  .map((f) => {
    const [, meta, raw] = readFileSync("content/docs/" + f, "utf8").split(/^---\s*$/m);
    const guide =
      f === "installation.mdx"
        ? installationGuide
        : f === "foldables.mdx"
          ? foldableGuide
          : (source: string) => source;
    const body = guide(raw)
      .replace("<ColorTokens />", () => tokenTable("color"))
      .replace(/<ScaleTokens kind="(\w+)" \/>/g, (_, kind) => tokenTable(kind));
    return {
      sourcePath: "apps/site/content/docs/" + f,
      slug: f === "index.mdx" ? "" : f.slice(0, -4),
      title: meta.match(/^title: (.+)/m)![1],
      description: meta.match(/^description: (.+)/m)![1],
      body,
    };
  });
pages.push({
  sourcePath: "packages/nitro-blocks/src/catalog.ts",
  slug: "components",
  title: "Components",
  description: "Browse all component families by category.",
  body: "<Catalog />",
});
for (const entry of catalog) {
  const { sourcePath, body } = await familyDocument(entry);
  pages.push({
    sourcePath,
    slug: "components/" + entry.slug,
    title: entry.name,
    description: entry.summary,
    body,
  });
  json(".generated/families/" + entry.slug + ".json", {
    shots: shots(entry.slug),
    clip: clip(entry.slug),
  });
}
const messages = JSON.parse(readFileSync("src/i18n/editorial.json", "utf8"));
const changelogEntries = readChangelog();
const terms = new Set<string>();
const navigation = [];
const indexFiles = [];
for (const lang of languages) {
  const file = "content/translations/" + lang + ".json";
  const dictionary: Record<string, string> = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : {};
  const words = { ...messages[lang], ...dictionary };
  const localize = translator(lang, words, terms);
  const resolve = (text: string) => localize(text);
  const manifest = [];
  const records = [];
  const urls = [pathFor(lang, "/"), pathFor(lang, "/privacy/")];
  const changelog = localizeChangelog(changelogEntries, lang, resolve);
  write("public" + changelogFeed(lang), changelog.feed);
  for (const page of [
    ...pages,
    { ...changelog, slug: "changelog", sourcePath: "apps/site/content/changelog/" },
  ]) {
    const { slug, sourcePath } = page;
    const url = pathFor(lang, "/docs/" + (slug ? slug + "/" : ""));
    const title =
      page.markdown !== undefined || slug.startsWith("components/")
        ? page.title
        : resolve(page.title);
    const description = page.markdown !== undefined ? page.description : resolve(page.description);
    const body =
      page.markdown !== undefined
        ? page.body
        : localizeMarkdown(
            page.body,
            resolve,
            lang,
            slug.startsWith("components/") ? page.title : undefined,
          ).replaceAll("__KIT_REPOSITORY_URL__", kitRepositoryUrl);
    const key = lang + "/" + (slug || "index");
    write(
      ".generated/docs/" + key + ".mdx",
      `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n---\n\n${renderInfraDiagrams(renderOtaDiagrams(body, resolve), resolve).trim()}\n`,
    );
    const markdown = portableMarkdown(
      renderInfraDiagrams(renderOtaDiagrams(page.markdown ?? body, resolve, true), resolve, true),
      slug,
      lang,
      resolve,
      icons,
    );
    write(
      "public/markdown/" + key + ".md",
      "# " + title + "\n\n" + description + "\n\n" + markdown + "\n",
    );
    manifest.push({ slug, title, description, url, key, sourcePath });
    records.push({
      id: key,
      title,
      description,
      url,
      searchTitle: slug === "theming" ? title + " " + resolve("dark mode, brand, theme") : title,
      body: markdown.replace(/```[\s\S]*?```/g, " ").replace(/<[^>]+>|\]\([^)]*\)/g, " "),
    });
    urls.push(url);
  }
  json(".generated/manifests/" + lang + ".json", manifest);
  const db = createSearchIndex(lang);
  await insertMultiple(db, records);
  json("public/search/" + lang + ".json", save(db));
  const sitemap = "/sitemap-" + lang + ".xml";
  write(
    "public" + sitemap,
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls.map((u) => "<url><loc>" + origin + u + "</loc></url>").join("") +
      "</urlset>",
  );
  navigation.push(...urls);
  indexFiles.push(sitemap);
}
json(".generated/paths.json", navigation);
json(".generated/terms.json", [...terms]);
write(
  "public/sitemap-index.xml",
  '<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    indexFiles.map((s) => "<sitemap><loc>" + origin + s + "</loc></sitemap>").join("") +
    "</sitemapindex>",
);
write(
  "public/_redirects",
  languages
    .flatMap((lang) =>
      Object.entries(docRedirects).flatMap(([from, to]) => [
        `${pathFor(lang, from)} ${pathFor(lang, to)} 301`,
        `${pathFor(lang, from).slice(0, -1)} ${pathFor(lang, to)} 301`,
      ]),
    )
    .join("\n") + "\n",
);
cpSync("public/sitemap-index.xml", "public/sitemap.xml");
write("public/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
write(
  "public/llms.txt",
  "# Nitro Blocks\n\n```sh\n" + install + "\n```\n\n" +
    pages
      .map(
        (page) =>
          `- [${page.title}](${origin}/markdown/en/${page.slug || "index"}.md): ${page.description}`,
      )
      .join("\n") +
    "\n",
);
