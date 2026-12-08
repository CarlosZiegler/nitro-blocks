import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import {
  clampStepperValue,
  createStepperModel,
  getStepperRange,
  stepperPrimitive,
  type StepperOptions,
} from "../src/components/stepper/primitive";

test("Stepper increments, decrements, clamps to bounds, and snaps to step", () => {
  const sources: ActionSource[] = [];
  const model = createStepperModel(() => ({
    min: 0,
    max: 10,
    step: 2,
    defaultValue: 4,
    onValueChange: (_, details) => sources.push(details.source),
  }));
  expect(model.get()).toBe(4);
  expect(model.actions.increment("user")).toBe("accepted");
  expect(model.get()).toBe(6);
  expect(model.actions.setValue(9, "agent")).toBe("accepted");
  expect(model.get()).toBe(10);
  expect(model.actions.increment("api")).toBe("accepted");
  expect(model.get()).toBe(10);
  expect(model.actions.setValue(-5, "api")).toBe("accepted");
  expect(model.get()).toBe(0);
  expect(model.actions.decrement("user")).toBe("accepted");
  expect(model.get()).toBe(0);
  expect(sources).toEqual(["user", "agent", "api"]);
});

test("Stepper wraps around bounds on even and uneven ranges when wraps is enabled", () => {
  const model = createStepperModel(() => ({
    min: 1,
    max: 12,
    step: 1,
    wraps: true,
    defaultValue: 12,
  }));
  expect(model.actions.increment("user")).toBe("accepted");
  expect(model.get()).toBe(1);
  expect(model.actions.decrement("user")).toBe("accepted");
  expect(model.get()).toBe(12);

  // Uneven range: 0, 3, 6, 9, 10 -> wraps to 0 (and 0 -> 10 -> 9).
  const uneven = createStepperModel(() => ({
    min: 0,
    max: 10,
    step: 3,
    wraps: true,
    defaultValue: 9,
  }));
  expect(uneven.actions.increment("user")).toBe("accepted");
  expect(uneven.get()).toBe(10);
  expect(uneven.actions.increment("user")).toBe("accepted");
  expect(uneven.get()).toBe(0);
  expect(uneven.actions.decrement("user")).toBe("accepted");
  expect(uneven.get()).toBe(10);
  expect(uneven.actions.decrement("user")).toBe("accepted");
  expect(uneven.get()).toBe(9);
});

test("uncontrolled Stepper derives render values from stored selection and incoming range", () => {
  const committed: StepperOptions = { min: 0, max: 10, step: 1, defaultValue: 8 };
  const model = createStepperModel(() => committed);
  expect(model.get()).toBe(8);

  // Lower max to 5, then restore max to 10 while committed options still hold max=5.
  committed.max = 5;
  expect(model.get()).toBe(5);
  expect(model.get({ min: 0, max: 10, step: 1 })).toBe(8);
  expect(model.get()).toBe(5);
});

test("Stepper respects controlled ownership, preventDefault, invalid numbers, and disabled state", () => {
  const options: StepperOptions = { min: 0, max: 10, step: 1, value: 5 };
  const model = createStepperModel(() => options);
  expect(model.actions.increment("agent")).toBe("requested");
  expect(model.get()).toBe(5);
  expect(model.actions.setValue(Number.NaN)).toBe("refused");

  options.onValueChange = (_, details) => details.preventDefault();
  expect(model.actions.decrement("user")).toBe("refused");

  options.disabled = true;
  expect(model.actions.increment("api")).toBe("disabled");
  expect(model.actions.decrement("api")).toBe("disabled");
  expect(model.actions.setValue(7, "api")).toBe("disabled");

  options.disabled = false;
  options.value = 8;
  expect(model.get()).toBe(8);
});

test("Stepper range sanitization and controller attachment", () => {
  expect(getStepperRange({ min: 10, max: 5, step: -1 })).toEqual({ min: 0, max: 100, step: 1 });
  expect(clampStepperValue(0.3, { min: 0, max: 1, step: 0.1 })).toBe(0.3);

  const api = stepperPrimitive.createApi();
  const model = createStepperModel(() => ({ min: 0, max: 5, defaultValue: 2 }));
  const detach = api.attach(model.actions);
  expect(api.current?.increment("api")).toBe("accepted");
  expect(model.get()).toBe(3);
  detach();
  expect(api.current).toBeUndefined();
});
