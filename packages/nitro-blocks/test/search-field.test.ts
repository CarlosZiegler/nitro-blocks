import { expect, test } from "bun:test";
import { cancelSearch, searchFieldPrimitive } from "../src/components/search-field/primitive";
import type { ActionSource } from "../src/core";
import { fieldGlassInteraction } from "../src/native/editing/field-styles";
import { createTextModel } from "../src/native/editing/text-model";

const unexpectedSettle = (): never => { throw new Error("Unexpected controlled request"); };

test("disabled glass neither reacts to touches nor participates in hit testing", () => {
  expect(fieldGlassInteraction(false)).toEqual({ interactive: true, isUserInteractionEnabled: true });
  expect(fieldGlassInteraction(true)).toEqual({ interactive: false, isUserInteractionEnabled: false });
});

test("cancel clears the search once and passes its original source to the value owner", () => {
  const seen: ActionSource[] = [];
  let blurred = 0;
  const model = createTextModel(() => ({
    defaultValue: "query",
    onValueChange: (_, details) => seen.push(details.source),
  }), false, () => ({ setValue() {}, focus: () => true, blur: () => { blurred += 1; return true; } }), () => {});
  const api = searchFieldPrimitive.createApi();
  api.attach({ ...model.actions, cancel(source = "api") {
    const result = cancelSearch(model.actions, {}, source, unexpectedSettle);
    return typeof result === "string" ? result : "requested";
  } });
  expect(api.current?.cancel("agent")).toBe("accepted");
  expect(seen).toEqual(["agent"]);
  expect(blurred).toBe(1);
});

test("cancel does not clear or blur if disabled, prevented or refused", () => {
  const blurred: string[] = [];
  const actions = {
    clear: () => "refused" as const,
    blur: () => { blurred.push("blurred"); return "accepted" as const; },
  };
  expect(cancelSearch(actions, { disabled: true }, "user", unexpectedSettle)).toBe("disabled");
  expect(cancelSearch(actions, { onCancel: (details) => details.preventDefault() }, "user", unexpectedSettle)).toBe("refused");
  expect(cancelSearch(actions, {}, "user", unexpectedSettle)).toBe("refused");
  expect(blurred).toEqual([]);
});

test.each(["accepted", "refused"] as const)("a controlled cancel waits for the owner's %s decision", async (decision) => {
  const events: string[] = [];
  let value = "Ceramics";
  const model = createTextModel(() => ({
    value,
    onValueChange: (next, details) => events.push(`clear:${details.source}:${next}`),
  }), false, () => null, () => {});
  const { promise, resolve } = Promise.withResolvers<void>();
  const cancel = cancelSearch({
    clear: model.actions.clear,
    blur: (source) => { events.push(`blur:${source}`); return "accepted"; },
  }, {}, "user", async (status, expected) => {
    expect(status).toBe("requested");
    await promise;
    return model.get() === expected ? "accepted" : "refused";
  }, () => events.push("haptic"));
  expect(events).toEqual(["clear:user:"]);
  if (decision === "accepted") value = "";
  resolve();
  expect(await cancel).toBe(decision);
  expect(events).toEqual(decision === "accepted" ? ["clear:user:", "blur:user", "haptic"] : ["clear:user:"]);
});
