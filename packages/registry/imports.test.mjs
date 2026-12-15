import assert from "node:assert/strict";
import { test } from "node:test";
import { moduleSources } from "./imports.mjs";

test("only static module specifiers can enter registry sources", () => {
  const code = 'import "one"; export { two } from "two"; // require("ignored")';
  assert.deepEqual(
    moduleSources(code).map(({ value }) => value),
    ["one", "two"],
  );
  for (const source of [
    'const load = () => import("module")',
    "function load(id) { return require(id); }",
    "const child = <View>{require?.(id)}</View>",
    'import value = require("module")',
  ]) {
    assert.throws(() => moduleSources(source), /Only static imports/);
  }
});
