import { expect, test } from "bun:test";
import type { ActionSource, ValueOptions } from "../src/core";
import {
  createSwitchModel,
  switchPrimitive,
  type SwitchValue,
} from "../src/components/switch/primitive";

test("Switch changes once, preserving the source and respecting cancellation", () => {
  const sources: ActionSource[] = [];
  const model = createSwitchModel(() => ({
    defaultValue: false,
    onValueChange: (checked, details) => {
      sources.push(details.source);
      if (!checked) details.preventDefault();
    },
  }));
  expect(model.get()).toBe(false);
  expect(model.actions.toggle("agent")).toBe("accepted");
  expect(model.get()).toBe(true);
  expect(model.actions.setChecked(true)).toBe("accepted");
  expect(model.actions.toggle("user")).toBe("refused");
  expect(model.get()).toBe(true);
  expect(sources).toEqual(["agent", "user"]);
});

test("Switch keeps the controlled value until its owner accepts and respects disabled state", () => {
  const options: ValueOptions<SwitchValue> = { value: false };
  const model = createSwitchModel(() => options);
  expect(model.actions.toggle()).toBe("requested");
  expect(model.get()).toBe(false);
  options.disabled = true;
  expect(model.actions.toggle()).toBe("disabled");
  expect(model.actions.setChecked(true)).toBe("disabled");
  options.disabled = false;
  options.value = true;
  expect(model.get()).toBe(true);
});

test("Switch controller attaches and detaches cleanly", () => {
  const api = switchPrimitive.createApi();
  const model = createSwitchModel(() => ({ defaultValue: false }));
  const detach = api.attach(model.actions);
  expect(api.current?.setChecked(true, "api")).toBe("accepted");
  expect(model.get()).toBe(true);
  detach();
  expect(api.current).toBeUndefined();
});
