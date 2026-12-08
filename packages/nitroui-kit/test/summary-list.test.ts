import { expect, test } from "bun:test";
import { toggleSummaryGroup } from "../src/components/summary-list/primitive";

test("toggles summary groups without mutating controlled input", () => {
  const previous = Object.freeze(["fees", "tax"]);
  expect(toggleSummaryGroup(previous, "fees")).toEqual(["tax"]);
  expect(toggleSummaryGroup(previous, "exchange")).toEqual(["fees", "tax", "exchange"]);
  expect(previous).toEqual(["fees", "tax"]);
});
