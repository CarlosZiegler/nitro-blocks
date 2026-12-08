import type { ComponentType, ReactNode } from "react";
import type { MDXComponents } from "mdx/types";
import type { FamilyMedia } from "../components/Reference";
export interface PageModule {
  default: ComponentType<{ components: MDXComponents }>;
  toc: (props: object) => { title: ReactNode; url: string; depth: number }[];
}
const entries = import.meta.glob<PageModule>("../../.generated/docs/**/*.mdx");
const media = import.meta.glob<{ default: FamilyMedia }>("../../.generated/families/*.json");
const cache = new Map<string, ReturnType<typeof read>>();
const loaded = new Map<string, Awaited<ReturnType<typeof read>>>();
async function read(key: string) {
  const slug = key.split("/components/")[1];
  const [page, family] = await Promise.all([
    entries["../../.generated/docs/" + key + ".mdx"](),
    slug ? media["../../.generated/families/" + slug + ".json"]() : undefined,
  ]);
  return { page, media: family?.default };
}
export function loadArticle(key: string) {
  let entry = cache.get(key);
  if (!entry) {
    entry = read(key).then(
      (article) => {
        loaded.set(key, article);
        return article;
      },
    ).catch((error) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, entry);
  }
  return entry;
}

/**
 * The article the route loader already awaited. Reading it synchronously keeps `use()` from
 * suspending on a promise React has not seen yet: that suspension hid the whole docs layout for a
 * frame on the first visit to each page and replayed the sidebar folders' open animation.
 */
export function loadedArticle(key: string) {
  return loaded.get(key);
}
