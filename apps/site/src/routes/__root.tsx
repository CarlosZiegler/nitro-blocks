import { lazy } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import { defineI18nUI } from "fumadocs-ui/i18n";
import { WipBanner } from "../components/Navigation";
import stylesheet from "../styles/site.css?url";
import marketingStylesheet from "../styles/marketing.css?url";
import { useLocale } from "../lib/locale";
import { i18n, languageTag, pathFor, type Language } from "../lib/languages";
import ui from "../i18n/fumadocs.json";

const SiteSearch = lazy(() => import("../components/Search").then((m) => ({ default: m.SiteSearch })));
const international = defineI18nUI(i18n, ui);
function NotFound() {
  const { t, url } = useLocale();
  return (
    <main style={{ padding: "8vw" }}>
      <h1>{t("Page not found")}</h1>
      <a href={url("/docs/")}>{t("Back to documentation")}</a>
    </main>
  );
}
function Root() {
  const { lang, path } = useLocale();
  return (
    <html lang={languageTag(lang)} suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href={path === "/" ? marketingStylesheet : stylesheet} />
        <HeadContent />
        {/* The static catalog has no query string. Hide stale results before first paint. */}
        {path === "/docs/components/" && (
          <script>{`
            if (new URLSearchParams(location.search).get("q")?.trim()) {
              document.documentElement.dataset.catalogFiltered = "";
            }
          `}</script>
        )}
      </head>
      <body>
        <RootProvider
          i18n={{
            ...international.provider(lang),
            onLocaleChange: (l) =>
              location.assign(pathFor(l as Language, path) + location.search + location.hash),
          }}
          search={{ SearchDialog: SiteSearch, preload: false }}
        >
          <WipBanner />
          <Outlet />
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
    ],
    links: [
      { rel: "icon", href: "/brand/favicon.svg" },
      { rel: "sitemap", href: "/sitemap-index.xml" },
    ],
  }),
  component: Root,
  notFoundComponent: NotFound,
});
