import { expect, test } from "bun:test";
import { createRegistry, REDACTED } from "../src/agent/registry";
import type { ActionSource } from "../src/core";
import { createSliderModel, type SliderOptions } from "../src/components/slider/primitive";

test("a slider drag changes several times and commits the final value once", () => {
  const events: [string, number, ActionSource][] = [];
  const model = createSliderModel(() => ({
    min: 0,
    max: 10,
    step: 2,
    onValueChange: (value, { source }) => events.push(["change", value, source]),
    onValueCommit: (value, { source }) => events.push(["commit", value, source]),
  }));
  model.startDrag();
  model.changePosition(0.23);
  model.changePosition(0.59);
  model.changePosition(0.65);
  model.endDrag(true);
  model.endDrag(true);
  expect(model.get()).toBe(6);
  expect(events).toEqual([
    ["change", 2, "user"],
    ["change", 6, "user"],
    ["commit", 6, "user"],
  ]);
});

test("cancelled, refused and disabled slider changes produce no commit", () => {
  const commits: number[] = [];
  const options: SliderOptions = {
    value: 20,
    onValueCommit: (value) => commits.push(value),
  };
  const model = createSliderModel(() => options);
  model.startDrag();
  model.changePosition(0.8);
  model.endDrag(false);
  expect(model.actions.setValue(30)).toBe("requested");
  expect(model.get()).toBe(20);
  options.onValueChange = (_, details) => details.preventDefault();
  expect(model.actions.increment("agent")).toBe("refused");
  options.disabled = true;
  expect(model.actions.decrement()).toBe("disabled");
  expect(commits).toEqual([]);
});

test("controlled drags settle against the sample captured by each release", async () => {
  const commits: number[] = [];
  const settlements: (() => void)[] = [];
  const options: SliderOptions = { value: 20, onValueCommit: (value) => commits.push(value) };
  const model = createSliderModel(
    () => options,
    undefined,
    (_, expected) => new Promise((resolve) => {
      settlements.push(() => resolve(options.value === expected ? "accepted" : "refused"));
    }),
  );
  for (const position of [0.4, 0.8]) {
    model.startDrag();
    model.changePosition(position);
    model.endDrag(true);
  }
  expect(commits).toEqual([]);
  expect(settlements).toHaveLength(2);
  options.value = 80;
  for (const complete of settlements) complete();
  await Promise.resolve();
  expect(commits).toEqual([80]);
});

test("a stepped slider reaches both endpoints and handles a partial last step", () => {
  const model = createSliderModel(() => ({ min: 0, max: 10, step: 4, defaultValue: 8 }));
  expect(model.actions.increment()).toBe("accepted");
  expect(model.get()).toBe(10);
  expect(model.actions.decrement()).toBe("accepted");
  expect(model.get()).toBe(8);
  expect(model.actions.setValue(Number.NaN)).toBe("refused");
  expect(model.actions.setValue(-50)).toBe("accepted");
  expect(model.get()).toBe(0);
});

test("agent ranges and selection state are redacted inside secret scopes", () => {
  const agent = createRegistry();
  agent.setForeground("catalog");
  agent.register("catalog", [], () => ({
    name: "Amount",
    role: "slider",
    component: "Slider",
    value: 80,
    range: { min: 40, max: 140, step: 5 },
    state: { checked: true, selected: true },
    secret: true,
  }));
  const entry = agent.snapshot()[0];
  expect(entry?.value).toBe(REDACTED);
  expect(entry?.range).toBeUndefined();
  expect(entry?.state?.checked).toBeUndefined();
  expect(entry?.state?.selected).toBeUndefined();
});

test("a replacement controlled value does not commit the refused request", async () => {
  const commits: number[] = [];
  const options: SliderOptions = { value: 20, onValueCommit: (value) => commits.push(value) };
  const model = createSliderModel(
    () => options,
    undefined,
    async (_, expected) => {
      await Promise.resolve();
      return options.value === expected ? "accepted" : "refused";
    },
  );
  const request = model.set(30);
  expect(request.status).toBe("requested");
  options.value = 25;
  expect(await request.settled).toBe("refused");
  expect(commits).toEqual([]);
});

test("the continuous variant keeps intermediate values even when a step is supplied", () => {
  const model = createSliderModel(() => ({ min: 0, max: 10, step: 4, variant: "continuous" }));
  model.changePosition(0.52);
  expect(model.get()).toBeCloseTo(5.2);
});

test("stepped drags suppress duplicate snapped positions without scheduling updates", () => {
  let updates = 0;
  const changes: number[] = [];
  const commits: number[] = [];
  const model = createSliderModel(
    () => ({
      min: 0,
      max: 100,
      step: 10,
      defaultValue: 50,
      onValueChange: (value) => changes.push(value),
      onValueCommit: (value) => commits.push(value),
    }),
    () => {
      updates += 1;
    },
  );
  model.startDrag();
  for (let i = 0; i < 60; i += 1) {
    model.changePosition(0.46 + (i / 60) * 0.08);
  }
  expect(updates).toBe(0);
  expect(changes).toEqual([]);
  expect(model.get()).toBe(50);

  model.changePosition(0.62);
  expect(updates).toBe(1);
  expect(changes).toEqual([60]);

  model.endDrag(true);
  expect(commits).toEqual([60]);
});

test("continuous and stepped samples dispatch in input order across a range change", () => {
  const events: [string, number][] = [];
  const options: SliderOptions = {
    onValueChange: (value) => events.push(["change", value]),
    onValueCommit: (value) => events.push(["commit", value]),
  };
  const model = createSliderModel(() => options);
  model.startDrag();
  model.changePosition(0.2);
  expect(events).toEqual([["change", 20]]);
  options.step = 10;
  model.changePosition(0.8);
  model.endDrag(true);
  expect(events).toEqual([["change", 20], ["change", 80], ["commit", 80]]);
  expect(model.get()).toBe(80);
});

test("back-to-back uncontrolled drags commit the value at each release", () => {
  const commits: number[] = [];
  const model = createSliderModel(() => ({ onValueCommit: (value) => commits.push(value) }));
  for (const position of [0.4, 0.8]) {
    model.startDrag();
    model.changePosition(position);
    model.endDrag(true);
  }
  expect(commits).toEqual([40, 80]);
});

test("a duplicate native start during a one-sample tap preserves the interaction", () => {
  const commits: number[] = [];
  const model = createSliderModel(() => ({ step: 10, onValueCommit: (value) => commits.push(value) }));
  model.startDrag();
  model.changePosition(0.6);
  model.startDrag();
  model.changePosition(0.6);
  model.endDrag(true);
  model.endDrag(true);
  expect(commits).toEqual([60]);
});

test("drag samples round exact half steps up and accept a partial upper endpoint", () => {
  const changes: number[] = [];
  const options: SliderOptions = {
    step: 25,
    onValueChange: (value) => changes.push(value),
  };
  const model = createSliderModel(() => options);
  model.startDrag();
  model.changePosition(0.124999);
  model.changePosition(0.125);
  model.changePosition(0.125001);
  model.endDrag(true);
  expect(changes).toEqual([25]);

  options.max = 95;
  model.startDrag();
  model.changePosition(85 / 95);
  model.changePosition(85.1 / 95);
  model.changePosition(1);
  model.endDrag(true);
  expect(changes).toEqual([25, 75, 95]);
});

test("an explicit setValue stores the clamped value after the range shrinks", () => {
  const changes: [number, ActionSource][] = [];
  const options: SliderOptions = {
    defaultValue: 8,
    max: 10,
    onValueChange: (value, { source }) => changes.push([value, source]),
  };
  const model = createSliderModel(() => options);
  options.max = 5;
  expect(model.get()).toBe(5);
  expect(model.actions.setValue(5)).toBe("accepted");
  expect(model.actions.setValue(5, "agent")).toBe("accepted");
  options.max = 10;
  expect(model.get()).toBe(5);
  expect(changes).toEqual([[5, "api"], [5, "agent"]]);
});

test("a controlled drag dispatches its return to the initial value before reconciliation", () => {
  const changes: number[] = [];
  const commits: number[] = [];
  const model = createSliderModel(() => ({
    value: 20,
    onValueChange: (value) => changes.push(value),
    onValueCommit: (value) => commits.push(value),
  }));
  model.startDrag();
  model.changePosition(0.8);
  model.changePosition(0.8);
  model.changePosition(0.2);
  model.endDrag(true);
  expect(changes).toEqual([80, 20]);
  expect(commits).toEqual([]);
});
