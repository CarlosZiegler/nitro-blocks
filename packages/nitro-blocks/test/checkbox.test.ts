import { expect, test } from "bun:test";
import type { ActionSource, ValueOptions } from "../src/core";
import {
  checkboxPrimitive,
  createCheckboxModel,
  type CheckboxValue,
} from "../src/components/checkbox/primitive";

test("Checkbox changes once, preserving the source and respecting cancellation", () => {
  const sources: ActionSource[] = [];
  const model = createCheckboxModel(() => ({
    defaultValue: "mixed",
    onValueChange: (checked, details) => {
      sources.push(details.source);
      if (!checked) details.preventDefault();
    },
  }));
  expect(model.get()).toBe("mixed");
  expect(model.actions.toggle("agent")).toBe("accepted");
  expect(model.get()).toBe(true);
  expect(model.actions.setChecked(true)).toBe("accepted");
  expect(model.actions.toggle("user")).toBe("refused");
  expect(model.get()).toBe(true);
  expect(sources).toEqual(["agent", "user"]);
});

test("Checkbox keeps the controlled value until its owner accepts and respects disabled state", () => {
  const options: ValueOptions<CheckboxValue> = { value: "mixed" };
  const model = createCheckboxModel(() => options);
  expect(model.actions.toggle()).toBe("requested");
  expect(model.get()).toBe("mixed");
  options.disabled = true;
  expect(model.actions.toggle()).toBe("disabled");
  expect(model.actions.setChecked(true)).toBe("disabled");
  options.disabled = false;
  options.value = true;
  expect(model.get()).toBe(true);
});

test("a binary checkbox refuses a mixed update when variant is explicit or omitted, while mixed accepts it", () => {
  const defaultBinary = createCheckboxModel(() => ({}));
  expect(defaultBinary.actions.setChecked("mixed", "agent")).toBe("refused");
  expect(defaultBinary.get()).toBe(false);

  const binary = createCheckboxModel(() => ({ variant: "binary" as const }));
  expect(binary.actions.setChecked("mixed", "agent")).toBe("refused");
  expect(binary.get()).toBe(false);

  const mixed = createCheckboxModel(() => ({ variant: "mixed" as const }));
  expect(mixed.actions.setChecked("mixed", "agent")).toBe("accepted");
  expect(mixed.get()).toBe("mixed");
});

test("Checkbox controller attaches and detaches cleanly", () => {
  const api = checkboxPrimitive.createApi();
  const model = createCheckboxModel(() => ({ defaultValue: false }));
  const detach = api.attach(model.actions);
  expect(api.current?.toggle("api")).toBe("accepted");
  expect(model.get()).toBe(true);
  detach();
  expect(api.current).toBeUndefined();
});
