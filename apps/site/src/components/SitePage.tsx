import { lazy, useEffect } from "react";
import { notFound, redirect } from "@tanstack/react-router";
import { Landing } from "./Landing";
import { landings, translate } from "../lib/locale";
import { catalog } from "../data/catalog";
import { languages, languageTag, origin, pathFor, splitPath } from "../lib/languages";
import { atomContentType, changelogFeed, changelogTitle } from "../lib/changelog";
import { docRedirects } from "../lib/redirects";

const Privacy = lazy(() => import("./Privacy").then((m) => ({ default: m.Privacy })));
const Document = lazy(() => import("./Document").then((m) => ({ default: m.Document })));

export async function resolvePage(pathname: string) {
  const { lang, path } = splitPath(pathname);
  const destination = docRedirects[path];
  if (destination) {
    throw redirect({
      to: "/",
      href: pathFor(lang, destination),
      statusCode: 301,
      reloadDocument: true,
    });
  }
  if (path === "/")
    return {
      title: landings[lang].title,
      description: landings[lang].description.replace("{count}", String(catalog.length)),
      info: null,
      lang,
      path,
    };
  if (path === "/privacy/") {
    const { privacyPolicies } = await import("../lib/privacy");
    return {
      title: privacyPolicies[lang].title,
      description: privacyPolicies[lang].description,
      info: null,
      lang,
      path,
    };
  }
  if (!path.startsWith("/docs/")) throw notFound();
  const slugs = path.slice(6).split("/").filter(Boolean);
  const [{ docsSource }, { loadArticle }] = await Promise.all([
    import("../lib/pages"),
    import("../lib/content"),
  ]);
  const result = docsSource.getPage(slugs, lang);
  if (!result) throw notFound();
  const info = result.data;
  await loadArticle(info.key);
  return { title: info.title, description: info.description, info, lang, path };
}
export type SiteData = Awaited<ReturnType<typeof resolvePage>>;
export function pageHead(data?: SiteData) {
  if (!data) return {};
  const { title, description, path, lang } = data;
  return {
    meta: [
      { title: title + " | Nitro Blocks" },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: origin + "/brand/icon.png" },
    ],
    links: [
      { rel: "canonical", href: origin + pathFor(lang, path) },
      ...languages.map((l) => ({
        rel: "alternate",
        hrefLang: languageTag(l),
        href: origin + pathFor(l, path),
      })),
      { rel: "alternate", hrefLang: "x-default", href: origin + path },
      {
        rel: "alternate",
        type: atomContentType,
        title: "Nitro Blocks · " + translate(lang, changelogTitle),
        href: origin + changelogFeed(lang),
      },
    ],
  };
}
export function SitePage({ data }: { data: SiteData }) {
  useEffect(() => {
    document.body.dataset.interactive = "true";
    return () => {
      delete document.body.dataset.interactive;
    };
  }, [data.path, data.lang]);
  if (data.info) return <Document info={data.info} />;
  return data.path === "/privacy/" ? <Privacy /> : <Landing />;
}
