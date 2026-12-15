import { ReferenceTable } from "./ReferenceTable";
import { use, useSyncExternalStore } from "react";
import { useRouter } from "@tanstack/react-router";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { DocsPage, DocsBody, DocsTitle, DocsDescription } from "fumadocs-ui/page";
import { MarkdownCopyButton } from "fumadocs-ui/layouts/docs/page";
import defaultComponents from "fumadocs-ui/mdx";
import { loadArticle, loadedArticle } from "../lib/content";
import { catalogView, pageTree, type PageInfo } from "../lib/pages";
import { useLocale } from "../lib/locale";
import { kitRepositoryUrl } from "../lib/site";
import { GitHubButton, GitHubIcon, Logo, ThemeToggle } from "./Navigation";
import { AppearancePreview, Catalog, CatalogContext } from "./Reference";
import { IconGallery } from "./IconGallery";
import {
  Callout,
  CardGrid,
  CompareTable,
  Figure,
  FileTree,
  LinkCard,
  PlatformBadges,
  Steps,
} from "./GuideVisuals";
import { CloudScreenshot, CloudScreenshotGallery } from "./CloudScreenshot";
import { Diagram } from "./Diagram";
import { CommunityVoices } from "./Community";
import { atomContentType, changelogFeed, changelogFeedLabel } from "../lib/changelog";
export function Document({ info }: { info: PageInfo }) {
  const { lang, t, url } = useLocale();
  const { history } = useRouter();
  const query = useSyncExternalStore(
    history.subscribe,
    () => new URLSearchParams(history.location.search).get("q") ?? "",
    () => null,
  );
  const { page, media } = loadedArticle(info.key) ?? use(loadArticle(info.key));
  const Body = page.default;
  const catalog = info.slug === "components" ? catalogView(lang, query ?? "") : null;
  const tree = catalog?.tree ?? pageTree(lang);
  const toc = catalog?.toc ?? (typeof page.toc === "function" ? page.toc({}) : page.toc);
  const directory = info.sourcePath.endsWith("/");
  const markdown = "/markdown/" + info.key + ".md";
  return (
    <DocsLayout
      tree={tree}
      nav={{ title: <Logo height={21} />, url: url("/"), children: <GitHubButton /> }}
      themeSwitch={{ enabled: false }}
      sidebar={{
        defaultOpenLevel: 0,
        footer: (
          <div className="docs-tools">
            <ThemeToggle />
            <GitHubButton />
          </div>
        ),
      }}
      containerProps={{ className: catalog && query === null ? "catalog-pending" : undefined }}
    >
      <DocsPage toc={toc} breadcrumb={{ enabled: true, includePage: true, includeSeparator: true }}>
        <DocsTitle id="_top">{info.title}</DocsTitle>
        <DocsDescription>{info.description}</DocsDescription>
        <div
          className={info.slug === "changelog" ? "page-actions changelog-actions" : "page-actions"}
        >
          <MarkdownCopyButton markdownUrl={markdown} />
          {info.slug === "changelog" && (
            <a href={changelogFeed(lang)} rel="alternate" type={atomContentType}>
              {t(changelogFeedLabel)}
            </a>
          )}
        </div>
        <DocsBody>
          <CatalogContext value={catalog && { query: query ?? "", groups: catalog.groups }}>
            <Body
              components={{
                ...defaultComponents,
                table: ReferenceTable,
                AppearancePreview: () =>
                  media && <AppearancePreview media={media} name={info.title} />,
                Catalog,
                IconGallery,
                Callout,
                CardGrid,
                CompareTable,
                Diagram,
                CloudScreenshot,
                CloudScreenshotGallery,
                Figure,
                GlassComparison: () => (
                  <div className="glass-comparison">
                    {[
                      ["glass", "Liquid Glass"],
                      ["light", "Opaque fallback"],
                    ].map(([mode, label]) => (
                      <figure key={mode}>
                        <img
                          src={`/shots/glass-surface-${mode}.webp`}
                          width={589}
                          height={1280}
                          alt=""
                          loading="lazy"
                        />
                        <figcaption>{t(label)}</figcaption>
                      </figure>
                    ))}
                  </div>
                ),
                FileTree,
                LinkCard,
                PlatformBadges,
                Steps,
                CommunityVoices,
              }}
            />
          </CatalogContext>
        </DocsBody>
        <a
          className="edit-page"
          href={`${kitRepositoryUrl}/${directory ? "tree" : "edit"}/main/${info.sourcePath}`}
        >
          <GitHubIcon /> {t(directory ? "View source on GitHub" : "Edit this page on GitHub")}
        </a>
      </DocsPage>
    </DocsLayout>
  );
}
