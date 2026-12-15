import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "nitro-blocks/catalog";
import { isDemoVisible, visibleCatalog } from "../src/demos/registry.ts";

test("the example catalog filters hidden demos and preserves the remaining kit entries", () => {
  assert.ok(catalog.some(({ slug }) => slug === "data-table"));
  assert.deepEqual(visibleCatalog, catalog.filter(({ slug }) => slug !== "data-table"));
});

test("visibility applies to both kit and example-only demo slugs", () => {
  assert.equal(isDemoVisible("data-table"), false);
  assert.equal(isDemoVisible("foldables"), false);
  assert.equal(isDemoVisible("button"), true);
  assert.equal(isDemoVisible("updates"), true);
});
