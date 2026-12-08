import assert from "node:assert/strict";
import { test } from "node:test";
import { groupedCatalog } from "../src/data/catalog";
import { catalogView, pageTree } from "../src/lib/pages";

const toggleButton = "/docs/components/toggle-button";
const switchPage = "/docs/components/switch";

function assertMatches(query: string, expected: [anchor: string, name: string, urls: string[]][]) {
  const { groups, toc, tree } = catalogView("en", query);
  assert.deepEqual(
    toc,
    expected.map(([url, title]) => ({ url, title, depth: 2 })),
  );
  assert.deepEqual(
    tree.children.map((folder) => {
      assert.equal(folder.type, "folder");
      assert.equal(folder.defaultOpen, true);
      return [
        folder.name,
        folder.children.map((item) => {
          assert.equal(item.type, "page");
          return item.url;
        }),
      ];
    }),
    expected.map(([, title, urls]) => [title, urls]),
  );
  assert.deepEqual(
    groups.map(({ id, entries }) => ["#" + id, entries.map((page) => page.url.replace(/\/$/, ""))]),
    expected.map(([anchor, , urls]) => [anchor, urls]),
  );
}

test("a match only shows categories and components with matching entries", () => {
  assertMatches(" ToGgLe ", [
    ["#actions", "Actions", [toggleButton]],
    ["#selection", "Selection", [switchPage]],
  ]);
});

test("a partial component name narrows both navigation lists", () => {
  assertMatches("toggle-butt", [["#actions", "Actions", [toggleButton]]]);
});

test("no matches leave both navigation lists empty", () => {
  assertMatches("no-match-123", []);
});

test("clearing the query restores every category and the full sidebar", () => {
  for (const query of ["", "  "]) {
    const { toc, tree } = catalogView("en", query);
    assert.deepEqual(
      toc.map(({ url }) => url),
      groupedCatalog.map(({ id }) => "#" + id),
    );
    assert.deepEqual(tree, pageTree("en"));
  }
});
