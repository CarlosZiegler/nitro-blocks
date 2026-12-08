import { expect, test } from "bun:test";
import { createRegistry, REDACTED } from "../src/agent/registry";
import type { ActionSource } from "../src/core";
import {
  clampRangeValue,
  createRangeSliderModel,
  formatRangeBound,
  getRangeSliderBounds,
  normalizeHistogram,
  parseRangeInput,
  snapNormalizedPosition,
  type RangeSliderOptions,
  type RangeValue,
} from "../src/components/range-slider/primitive";

test("thumbs cannot cross and enforce minDistance during dragging and setting", () => {
  const bounds = getRangeSliderBounds({ min: 0, max: 1400, step: 20, minDistance: 100 });
  expect(clampRangeValue([600, 500], bounds, "min")).toEqual([400, 500]);
  expect(clampRangeValue([400, 420], bounds, "max")).toEqual([400, 500]);
  expect(clampRangeValue([1380, 1400], bounds, "min")).toEqual([1300, 1400]);
  expect(clampRangeValue([-50, 2000], bounds)).toEqual([0, 1400]);
});

test("a live drag emits changes on snapped values and commits once on release", () => {
  const events: [string, RangeValue, ActionSource][] = [];
  const model = createRangeSliderModel(() => ({
    updateOn: "live",
    min: 0,
    max: 100,
    step: 10,
    minDistance: 20,
    defaultValue: [20, 80],
    onValueChange: (val, { source }) => events.push(["change", val, source]),
    onValueCommit: (val, { source }) => events.push(["commit", val, source]),
  }));

  model.startDrag("min");
  model.changePositions(0.22, 0.8, "min");
  model.changePositions(0.38, 0.8, "min");
  model.changePositions(0.75, 0.8, "min"); // Clamped to 80 - 20 = 60.
  model.endDrag(true);
  model.endDrag(true);

  expect(model.get()).toEqual([60, 80]);
  expect(events).toEqual([
    ["change", [40, 80], "user"],
    ["change", [60, 80], "user"],
    ["commit", [60, 80], "user"],
  ]);
});

test("cancelled, refused, and disabled changes produce no commit", () => {
  const commits: RangeValue[] = [];
  const options: RangeSliderOptions = {
    min: 0,
    max: 100,
    step: 10,
    value: [20, 80],
    onValueCommit: (val) => commits.push(val),
  };
  const model = createRangeSliderModel(() => options);

  model.startDrag("max");
  model.changePositions(0.2, 0.5, "max");
  model.endDrag(false);
  expect(model.get()).toEqual([20, 80]);

  options.onValueChange = (_, details) => details.preventDefault();
  expect(model.actions.incrementMin("agent")).toBe("refused");

  options.disabled = true;
  expect(model.actions.setRange([10, 90])).toBe("disabled");
  expect(model.actions.setMin(10)).toBe("disabled");
  expect(model.actions.setMax(90)).toBe("disabled");
  expect(model.actions.reset()).toBe("disabled");
  expect(commits).toEqual([]);
});

test("controlled range drag commits only when owner accepts the final tuple", async () => {
  const commits: RangeValue[] = [];
  const options: RangeSliderOptions = {
    min: 0,
    max: 100,
    step: 10,
    value: [20, 80],
    onValueCommit: (val) => commits.push(val),
  };
  const model = createRangeSliderModel(
    () => options,
    undefined,
    async (_, expected) => {
      await Promise.resolve();
      return options.value?.[0] === expected[0] && options.value?.[1] === expected[1]
        ? "accepted"
        : "refused";
    },
  );

  const req = model.setRange([30, 70], "agent");
  expect(req.status).toBe("requested");
  options.value = [30, 70];
  expect(await req.settled).toBe("accepted");
  expect(commits).toEqual([[30, 70]]);

  const refused = model.setThumb("min", 50, "agent");
  options.value = [35, 70];
  expect(await refused.settled).toBe("refused");
  expect(commits).toEqual([[30, 70]]);
});

test("open-ended max formatting and input parsing handle 1400+ and currency symbols", () => {
  expect(formatRangeBound(1400, { bound: "max", openEnded: true }, { prefix: "$" })).toBe("$1400+");
  expect(formatRangeBound(1200, { bound: "max", openEnded: false }, { prefix: "$" })).toBe("$1200");
  expect(formatRangeBound(1400, { bound: "max", openEnded: true }, { openEndedMaxSuffix: " and up" })).toBe(
    "1400 and up",
  );

  expect(parseRangeInput("$1,400+")).toBe(1400);
  expect(parseRangeInput("1400+")).toBe(1400);
  expect(parseRangeInput("€ 250")).toBe(250);
  expect(parseRangeInput("R$ 1.250,50")).toBe(1250.5);
  expect(parseRangeInput("12,5")).toBe(12.5);
  expect(parseRangeInput("   ")).toBeNull();
  expect(parseRangeInput("abc")).toBeNull();
});

test("histogram normalization handles normal, empty, zero, and non-finite bins", () => {
  expect(normalizeHistogram()).toEqual([]);
  expect(normalizeHistogram([])).toEqual([]);
  expect(normalizeHistogram([0, 0, 0])).toEqual([0, 0, 0]);
  expect(normalizeHistogram([0, 25, 100, 50])).toEqual([0, 0.25, 1, 0.5]);
  expect(normalizeHistogram([-5, Number.NaN, 10, 5])).toEqual([0, 0, 1, 0.5]);
});

test("step adjustments and reset respect bounds and non-crossing", () => {
  const model = createRangeSliderModel(() => ({
    min: 0,
    max: 100,
    step: 10,
    minDistance: 20,
    defaultValue: [40, 60],
  }));

  // Trying to increment min past 60 - 20 stays at 40.
  expect(model.actions.incrementMin("user")).toBe("accepted");
  expect(model.get()).toEqual([40, 60]);

  expect(model.actions.decrementMin("user")).toBe("accepted");
  expect(model.get()).toEqual([30, 60]);

  expect(model.actions.incrementMax("user")).toBe("accepted");
  expect(model.get()).toEqual([30, 70]);

  expect(model.actions.decrementMax("user")).toBe("accepted");
  expect(model.get()).toEqual([30, 60]);

  expect(model.actions.setMin(Number.NaN)).toBe("refused");
  expect(model.actions.setRange([Number.POSITIVE_INFINITY, 80])).toBe("refused");

  expect(model.actions.reset("api")).toBe("accepted");
  expect(model.get()).toEqual([0, 100]);
});

test("secret agent scope redacts range slider values and bounds", () => {
  const agent = createRegistry();
  agent.setForeground("filters");
  agent.register("filters", [], () => ({
    component: "RangeSlider",
    role: "slider",
    name: "Salary range",
    value: "80000..140000",
    range: { min: 40000, max: 200000, step: 5000 },
    secret: true,
  }));
  const entry = agent.snapshot()[0];
  expect(entry?.value).toBe(REDACTED);
  expect(entry?.range).toBeUndefined();
});

test("normalized snap matches the native step grid, including a short last step", () => {
  expect(snapNormalizedPosition(0.96, 0.3)).toBe(1);
  expect(snapNormalizedPosition(0.5, 0.3)).toBeCloseTo(0.6);
  expect(snapNormalizedPosition(0.22, 0.1)).toBeCloseTo(0.2);
  expect(snapNormalizedPosition(0.44, 0)).toBeCloseTo(0.44);
  expect(snapNormalizedPosition(Number.NaN, 0.1)).toBe(0);
});

test("samples inside the current step do not reconcile during a drag", () => {
  let reconciles = 0;
  const model = createRangeSliderModel(
    () => ({
      updateOn: "live",
      min: 0,
      max: 100,
      step: 10,
      defaultValue: [20, 80] as RangeValue,
    }),
    () => {
      reconciles += 1;
    },
  );
  model.startDrag("min");
  const afterStart = reconciles;
  model.changePositions(0.22, 0.8, "min");
  model.changePositions(0.25, 0.8, "min");
  model.changePositions(0.38, 0.8, "min");
  expect(reconciles).toBe(afterStart);
  model.endDrag(true);
  expect(reconciles).toBe(afterStart + 1);
  expect(model.get()).toEqual([40, 80]);
});

/** Mirrors `useNativeValue`: every reconcile and drag snapshot change writes the native tuple. */
function withNativeWrites(options: RangeSliderOptions, settle?: (expected: RangeValue) => "accepted" | "refused") {
  const writes: RangeValue[] = [];
  const write = () => {
    const next = model.nativeValue();
    if (next) writes.push(next);
  };
  const model = createRangeSliderModel(
    () => options,
    write,
    settle ? (_, expected) => settle(expected) : undefined,
  );
  model.dragSnapshot.subscribe(write);
  /** A parent re-render: `useNativeValue` writes on every render, not only on reconciles. */
  const rerender = write;
  return { model, writes, rerender };
}

const dragOptions = { min: 0, max: 100, step: 10, minDistance: 20 } as const;

for (const updateOn of ["commit", "live"] as const) {
  test(`an uncontrolled ${updateOn} drag never writes the pre-drag tuple back to the thumb`, () => {
    const events: [string, RangeValue][] = [];
    const { model, writes } = withNativeWrites({
      ...dragOptions,
      updateOn,
      defaultValue: [20, 80],
      onValueChange: (next) => events.push(["change", next]),
      onValueCommit: (next) => events.push(["commit", next]),
    });

    model.startDrag("min");
    model.changePositions(0.4, 0.8, "min");
    model.changePositions(0.5, 0.8, "min");
    expect(model.displayed()).toEqual([50, 80]);
    expect(model.get()).toEqual(updateOn === "live" ? [50, 80] : [20, 80]);
    // Native release order: the final tuple arrives, then the end of the gesture.
    model.changePositions(0.5, 0.8, "min");
    model.endDrag(true);

    const firstMove = writes.findIndex((write) => write[0] === 40);
    expect(firstMove).toBeGreaterThan(-1);
    expect(writes.slice(firstMove).filter((write) => write[0] === 20)).toEqual([]);
    expect(writes.at(-1)).toEqual([50, 80]);
    expect(model.displayed()).toEqual([50, 80]);
    expect(events).toEqual(
      updateOn === "live"
        ? [["change", [40, 80]], ["change", [50, 80]], ["commit", [50, 80]]]
        : [["change", [50, 80]], ["commit", [50, 80]]],
    );
  });

  test(`a controlled ${updateOn} drag shows the finger tuple until the owner answers on release`, () => {
    const events: [string, RangeValue][] = [];
    const options: RangeSliderOptions = {
      ...dragOptions,
      updateOn,
      value: [20, 80],
      // The owner lags: it only applies the tuple it receives on release (see below).
      onValueChange: (next) => events.push(["change", next]),
      onValueCommit: (next) => events.push(["commit", next]),
    };
    const { model, writes } = withNativeWrites(options, (expected) =>
      options.value?.[0] === expected[0] && options.value?.[1] === expected[1] ? "accepted" : "refused",
    );

    model.startDrag("min");
    model.changePositions(0.4, 0.8, "min");
    model.changePositions(0.6, 0.8, "min");
    expect(model.get()).toEqual([20, 80]);
    expect(model.displayed()).toEqual([60, 80]);
    expect(writes.at(-1)).toEqual([60, 80]);
    const firstMove = writes.findIndex((write) => write[0] === 40);
    expect(firstMove).toBeGreaterThan(-1);

    if (updateOn === "live") {
      // The lagging owner catches up with the last live tuple before the finger lifts.
      options.value = [60, 80];
    } else {
      // The owner accepts the released tuple synchronously.
      options.onValueChange = (next) => {
        events.push(["change", next]);
        options.value = next;
      };
    }
    model.endDrag(true);
    expect(writes.at(-1)).toEqual([60, 80]);
    expect(events.at(-1)).toEqual(["commit", [60, 80]]);
    expect(writes.slice(firstMove).filter((write) => write[0] === 20)).toEqual([]);
  });
}

test("a refused commit-mode drag returns the thumb to the owner's tuple after release", () => {
  const options: RangeSliderOptions = {
    ...dragOptions,
    value: [20, 80],
    onValueChange: (_, details) => details.preventDefault(),
  };
  const { model, writes } = withNativeWrites(options);
  model.startDrag("max");
  model.changePositions(0.2, 0.5, "max");
  expect(writes.at(-1)).toEqual([20, 50]);
  model.endDrag(true);
  expect(writes.at(-1)).toEqual([20, 80]);
  expect(model.displayed()).toEqual([20, 80]);
});

test("a cancelled commit-mode drag notifies nobody and restores the committed tuple", () => {
  const events: RangeValue[] = [];
  const { model, writes } = withNativeWrites({
    ...dragOptions,
    defaultValue: [20, 80],
    onValueChange: (next) => events.push(next),
    onValueCommit: (next) => events.push(next),
  });
  model.startDrag("min");
  model.changePositions(0.4, 0.8, "min");
  model.endDrag(false);
  expect(events).toEqual([]);
  expect(writes.at(-1)).toEqual([20, 80]);
});

for (const controlled of [false, true]) {
  test(`a ${controlled ? "controlled" : "uncontrolled"} commit drag without live reports never writes the pre-drag tuple mid-gesture`, () => {
    const events: [string, RangeValue][] = [];
    const options: RangeSliderOptions = {
      ...dragOptions,
      updateOn: "commit",
      ...(controlled ? { value: [20, 80] as RangeValue } : { defaultValue: [20, 80] as RangeValue }),
      onValueChange: (next) => {
        events.push(["change", next]);
        if (controlled) options.value = next;
      },
      onValueCommit: (next) => events.push(["commit", next]),
    };
    const { model, writes, rerender } = withNativeWrites(options, (expected) =>
      options.value?.[0] === expected[0] && options.value?.[1] === expected[1] ? "accepted" : "refused",
    );
    rerender();
    expect(writes).toEqual([[20, 80]]);

    // With `liveDrag` off the host reports nothing until release; the thumb moves natively.
    model.startDrag("min");
    rerender();
    rerender();
    expect(writes).toEqual([[20, 80]]);
    expect(model.nativeValue()).toBeUndefined();

    // Native release order: the final tuple, then the end of the gesture.
    model.changePositions(0.5, 0.8, "min");
    model.endDrag(true);
    rerender();
    expect(writes.slice(1).every((write) => write[0] === 50)).toBe(true);
    expect(writes.at(-1)).toEqual([50, 80]);
    expect(events).toEqual([
      ["change", [50, 80]],
      ["commit", [50, 80]],
    ]);
  });
}

test("a cancelled drag without live reports writes the committed tuple back after release", () => {
  const { model, writes, rerender } = withNativeWrites({ ...dragOptions, defaultValue: [20, 80] });
  model.startDrag("max");
  rerender();
  expect(writes).toEqual([]);
  model.endDrag(false);
  expect(writes.at(-1)).toEqual([20, 80]);
});
