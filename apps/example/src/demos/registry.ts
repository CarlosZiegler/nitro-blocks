import { catalog } from "nitro-blocks/catalog";

type DemoOptions = { hidden?: boolean };

/** Example app options keyed by demo slug. The shared kit catalog also feeds the docs. */
const demoRegistry: Partial<Record<string, DemoOptions>> = {
  "data-table": { hidden: true },
  foldables: { hidden: true },
};

export function isDemoVisible(slug: string): boolean {
  return demoRegistry[slug]?.hidden !== true;
}

export const visibleCatalog = catalog.filter(({ slug }) => isDemoVisible(slug));
