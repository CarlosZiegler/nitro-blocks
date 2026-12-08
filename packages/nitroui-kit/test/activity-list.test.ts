import { expect, test } from "bun:test";
import { createActivityData, diffActivityData } from "../src/components/activity-list/data";

test("formats a cancelled FX row and preserves the original item under its stable ID", () => {
  const item = {
    id: "wire",
    title: "Test exchange",
    amount: { currency: "USD", minorUnits: -550 },
    secondaryAmount: { currency: "EUR", minorUnits: 478 },
    status: "cancelled" as const,
    logoUrl: "http://example.test/mark.png",
  };
  const result = createActivityData(
    [
      { id: "empty", label: "Empty", items: [] },
      { id: "today", label: "Today", items: [item] },
    ],
    "en-US",
  );
  expect(result.sections).toHaveLength(1);
  expect(result.sections[0]?.rows[0]).toMatchObject({
    id: "wire",
    amount: "-$5.50",
    secondaryAmount: "+€4.78",
    subtitle: "Cancelled",
    cancelled: true,
    positive: false,
    logoUrl: "",
  });
  expect(result.index.get(item.id)).toBe(item);
});

test("sends changed rows and removes old rows without resending the remaining transaction payloads", () => {
  const purchase = { id: "coffee", title: "Coffee", amount: { currency: "USD", minorUnits: -450 } };
  const refund = { ...purchase, id: "refund", amount: { currency: "USD", minorUnits: 450 } };
  const removed = { ...purchase, id: "removed" };
  const data = (items: (typeof purchase)[]) =>
    createActivityData([{ id: "today", label: "Today", items }], "en").sections;
  const before = data([purchase, refund, removed]);
  expect(
    diffActivityData(before, data([{ ...purchase, title: "Updated" }, refund, removed])),
  ).toEqual({
    order: undefined,
    changes: [expect.objectContaining({ id: "coffee", title: "Updated" })],
    removals: [],
  });
  const result = diffActivityData(before, data([refund, purchase]));
  expect(result).toEqual({
    order: [{ id: "today", label: "Today", rowIds: ["refund", "coffee"] }],
    changes: [],
    removals: ["removed"],
  });
  expect(diffActivityData(before, data([purchase, refund, removed]))).toEqual({
    order: undefined,
    changes: [],
    removals: [],
  });
});

test("rejects duplicate section and transaction IDs before applying a native update", () => {
  const row = { id: "coffee", title: "Coffee", amount: { currency: "USD", minorUnits: -450 } };
  const section = { id: "today", label: "Today", items: [row] };
  expect(() => createActivityData([section, section], "en")).toThrow(
    "Duplicate activity section ID",
  );
  expect(() => createActivityData([section, { ...section, id: "yesterday" }], "en")).toThrow(
    "Duplicate activity item ID",
  );
});
