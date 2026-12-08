import { useRef } from "react";
import { useDocsSearch, type SearchClient } from "fumadocs-core/search/client";
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from "fumadocs-ui/components/dialog/search";
import stylesheet from "../styles/site.css?url";
import { useLocale } from "../lib/locale";
import type { Language } from "../lib/languages";

async function database(lang: Language) {
  const [response, { load, search }, { createSearchIndex }] = await Promise.all([
    fetch("/search/" + lang + ".json"),
    import("@orama/orama"),
    import("../lib/search-index"),
  ]);
  if (!response.ok) throw new Error("Search index could not be loaded");
  const db = createSearchIndex(lang);
  load(db, await response.json());
  return { db, search };
}
const databases = new Map<Language, ReturnType<typeof database>>();
export function SiteSearch(props: SharedProps) {
  const { lang, path } = useLocale();
  const returnFocus = useRef<HTMLElement | null>(null);
  const client: SearchClient = {
    deps: [lang],
    async search(query) {
      let pending = databases.get(lang);
      if (!pending) {
        pending = database(lang).catch((error) => {
          databases.delete(lang);
          throw error;
        });
        databases.set(lang, pending);
      }
      const { db, search } = await pending;
      const results = await search(db, {
        term: query,
        properties: ["searchTitle", "description", "body"],
        boost: { searchTitle: 10, description: 3 },
        limit: 24,
      });
      return results.hits.map(({ document: d }) => ({
        id: d.url,
        type: "page",
        url: d.url,
        content: d.title,
      }));
    },
  };
  const state = useDocsSearch({ client, delayMs: 100 });
  return (
    <>
      {path === "/" && <link rel="stylesheet" href={stylesheet} precedence="default" />}
      <SearchDialog {...state} {...props}>
        <SearchDialogOverlay className="search-overlay" />
        <SearchDialogContent
          className="search-dialog"
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            returnFocus.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            // A global shortcut has no Radix trigger to restore focus to.
            if (returnFocus.current?.isConnected) {
              event.preventDefault();
              returnFocus.current.focus({ preventScroll: true });
            }
          }}
        >
          <SearchDialogHeader>
            <SearchDialogIcon />
            <SearchDialogInput />
            <SearchDialogClose />
          </SearchDialogHeader>
          <SearchDialogList />
        </SearchDialogContent>
      </SearchDialog>
    </>
  );
}
