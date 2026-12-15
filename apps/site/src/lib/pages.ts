import { loader, type Source, type MetaData } from "fumadocs-core/source";
import { i18n, type Language } from "./languages";
import { groupedCatalog, implementationLabel } from "../data/catalog";
import en from "../../.generated/manifests/en.json";
import de from "../../.generated/manifests/de.json";
import fr from "../../.generated/manifests/fr.json";
import pt from "../../.generated/manifests/pt-br.json";
import { translate } from "./locale";
import type { Root, Item, Folder } from "fumadocs-core/page-tree";
export const manifests = { en, de, fr, "pt-br": pt };
export type PageInfo = (typeof en)[number];
const files = Object.values(manifests)
  .flat()
  .map((data) => ({ type: "page" as const, path: data.key + ".mdx", data }));
const source: Source<{ pageData: PageInfo; metaData: MetaData }> = { files };
export const docsSource = loader({ baseUrl: "/docs", i18n, source });
function pageItem(page: PageInfo): Item {
  return { type: "page", name: page.title, url: page.url.replace(/\/$/, "") };
}

export function pageTree(lang: Language): Root {
  const pages = manifests[lang];
  const item = (slug: string) => pageItem(pages.find((p) => p.slug === slug)!);
  const folder = (name: string, slugs: string[], open = false): Folder => ({
    type: "folder",
    name: translate(lang, name),
    defaultOpen: open,
    children: slugs.map(item),
  });
  return {
    $id: lang,
    name: "Nitro Blocks",
    children: [
      folder("Getting started", ["", "installation", "platform-support"], true),
      folder(
        "Design and customization",
        ["theming", "styles", "motion-and-feel", "liquid-glass"],
        true,
      ),
      folder("Core patterns", [
        "forms",
        "controllers",
        "agent-api",
        "accessibility",
        "lists-and-grids",
        "foldables",
        "charts",
      ]),
      folder("Shipping and migration", [
        "testing",
        "publish-your-app",
        "nitro-ship-vs-eas",
        "ota-updates",
        "self-host-ota",
        "nitro-cloud",
        "nitro-cloud-agents",
        "self-host-nitro-cloud",
        "nitroui-vs-react-native",
      ]),
      item("changelog"),
      { type: "separator", name: translate(lang, "Reference") },
      item("components"),
      item("icons"),
      item("theme-tokens"),
      ...groupedCatalog.map((g) =>
        folder(
          g.title,
          g.entries.map((e) => "components/" + e.slug),
        ),
      ),
    ],
  };
}

export function catalogView(lang: Language, query: string) {
  const filter = query.trim().toLocaleLowerCase();
  const groups = groupedCatalog
    .map(({ id, title, entries }) => {
      const name = translate(lang, title);
      const matches = entries.flatMap((entry) => {
        const page = manifests[lang].find((p) => p.slug === "components/" + entry.slug)!;
        const terms = [
          page.title,
          page.description,
          name,
          entry.slug,
          entry.category,
          entry.implementation,
          translate(lang, implementationLabel[entry.implementation]),
          entry.glass ? "Liquid Glass " + translate(lang, "Glass") : "",
          ...entry.kitA,
          ...entry.kitC,
        ];
        return terms.join(" ").toLocaleLowerCase().includes(filter) ? [page] : [];
      });
      return { id, title: name, entries: matches };
    })
    .filter(({ entries }) => entries.length > 0);
  const toc = groups.map(({ id, title }) => ({ title, url: "#" + id, depth: 2 }));
  const fullTree = pageTree(lang);
  const tree: Root = filter
    ? {
        ...fullTree,
        // Fumadocs caches the tree by ID and rerenders the sidebar when it changes.
        $id: [lang, "catalog", ...groups.flatMap(({ entries }) => entries.map((p) => p.slug))].join(
          ":",
        ),
        // The current page still supplies its breadcrumb and mobile TOC label.
        fallback: fullTree,
        children: groups.map(({ title, entries }) => ({
          type: "folder",
          name: title,
          defaultOpen: true,
          children: entries.map(pageItem),
        })),
      }
    : fullTree;
  return { groups, toc, tree };
}
