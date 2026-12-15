import assert from "node:assert/strict";
import { test } from "node:test";
import { moduleSources } from "./imports.mjs";

test("only static module specifiers can enter registry sources", () => {
  const code =
    'import "one"; export { two } from "two"; const label = "require"; // require("ignored")';
  assert.deepEqual(
    moduleSources(code).map(({ value }) => value),
    ["one", "two"],
  );
  for (const source of [
    'const load = () => import("module")',
    "function load(id) { return require(id); }",
    "const child = <View>{require?.(id)}</View>",
    'import value = require("module")',
    "globalThis.require(id)",
    "(0, require)(id)",
    "module.require.call(module, id)",
    "const load = require; load(id)",
    "const load = globalThis.require; load(id)",
    'globalThis?.["require"]?.(id)',
    "module[`require`](id)",
    "const { require: load } = module; load(id)",
    'const { "require": load } = globalThis; load(id)',
    "const load = (require as Function).bind(null); load(id)",
  ]) {
    assert.throws(() => moduleSources(source), /Only static imports/, source);
  }
});
