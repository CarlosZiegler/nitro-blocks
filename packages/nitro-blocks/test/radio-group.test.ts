import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { radioGroupPrimitive } from "../src/components/radio-group/primitive";
import {
  createSingleSelection,
  type SelectionOptions,
} from "../src/native/selection/single-selection";

const options = [
  { value: "first", label: "First" },
  { value: "second", label: "Second" },
  { value: "disabled", label: "Disabled", disabled: true },
];

test("RadioGroup attaches a single selection controller and refuses disabled or unknown choices", () => {
  const api = radioGroupPrimitive.createApi();
  const sources: ActionSource[] = [];
  const model = createSingleSelection(
    () => ({
      options,
      onValueChange: (_, details) => sources.push(details.source),
    }),
    () => {},
  );
  const detach = api.attach(model.actions);
  expect(model.get()).toBe("first");
  expect(api.current?.select("disabled", "user")).toBe("disabled");
  expect(api.current?.select("missing")).toBe("unavailable");
  expect(api.current?.select("second", "agent")).toBe("accepted");
  expect(api.current?.select("second")).toBe("accepted");
  expect(model.get()).toBe("second");
  expect(sources).toEqual(["agent"]);
  detach();
  expect(api.current).toBeUndefined();
});

test("RadioGroup preserves the controlled owner and permits cancellation", () => {
  const current: SelectionOptions = { options, value: "second" };
  const model = createSingleSelection(
    () => current,
    () => {},
  );
  expect(model.actions.select("first")).toBe("requested");
  expect(model.get()).toBe("second");
  current.onValueChange = (_, details) => details.preventDefault();
  expect(model.actions.select("first", "user")).toBe("refused");
  current.disabled = true;
  expect(model.actions.select("first")).toBe("disabled");
});

test("selection requests the fallback when the controlled choice has been removed", () => {
  const changes: string[] = [];
  const current: SelectionOptions = {
    options,
    value: "removed",
    onValueChange: (value) => changes.push(value),
  };
  const model = createSingleSelection(
    () => current,
    () => {},
  );
  expect(model.get()).toBe("first");
  expect(model.actions.select("first", "user")).toBe("requested");
  expect(changes).toEqual(["first"]);
  current.value = "first";
  expect(model.actions.select("first", "user")).toBe("accepted");
  expect(changes).toEqual(["first"]);
});
