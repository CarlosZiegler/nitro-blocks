/**
 * The kit's catalog is the single source for navigation, component pages and coverage.
 * It is plain data with no runtime imports, so the site reads it straight from the package.
 */
import { packageName } from "../../../../packages/registry/distribution.json";
import {
  catalog,
  categories,
  type CatalogCategory,
  type CatalogEntry,
  type Implementation,
} from "../../../../packages/nitro-blocks/src/catalog";

export { catalog, categories };
export type { CatalogCategory, CatalogEntry, Implementation };

export const implementationLabel: Record<Implementation, string> = {
  native: "Native host",
  composed: "Composed",
  navigation: "Native presentation",
};

export const implementationHint: Record<Implementation, string> = {
  native: "Uses a platform host. Some controls use a composed Android fallback.",
  composed: "Built from renderer views, with native press or accessibility hosts where needed.",
  navigation: "Presented by the NitroUI navigator as a native sheet.",
};

export function categoryTitle(id: CatalogCategory): string {
  return categories.find((category) => category.id === id)?.title ?? id;
}

export const groupedCatalog = categories.map((category) => ({
  ...category,
  entries: catalog.filter((entry) => entry.category === category.id),
}));

export function findFamily(slug: string): CatalogEntry | undefined {
  return catalog.find((entry) => entry.slug === slug);
}

/** `nitro-blocks/<slug>`: every family is a subpath export of the package. */
export function importPath(slug: string): string {
  return `${packageName}/${slug}`;
}
