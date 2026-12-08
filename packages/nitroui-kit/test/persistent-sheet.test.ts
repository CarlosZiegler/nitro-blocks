import { expect, test } from "bun:test";
import {
  assertPersistentSheetLabels,
  clampPersistentSheetIndex,
  createPersistentSheetModel,
  persistentSheetReason,
  resolvePersistentSheetSnapPoints,
  type PersistentSheetOptions,
} from "../src/components/persistent-sheet/primitive";

test("resolves the default peek, half and full snap points for the native sheet", () => {
  expect(resolvePersistentSheetSnapPoints()).toEqual([
    { fraction: 0, points: 120 },
    { fraction: 0.5, points: 0 },
    { fraction: 1, points: 0 },
  ]);
  expect(resolvePersistentSheetSnapPoints([{ points: 80 }, { points: 240 }, 0.92])).toEqual([
    { fraction: 0, points: 80 },
    { fraction: 0, points: 240 },
    { fraction: 0.92, points: 0 },
  ]);
});

test("rejects empty, non-increasing and out-of-range snap points", () => {
  expect(() => resolvePersistentSheetSnapPoints([])).toThrow(RangeError);
  expect(() => resolvePersistentSheetSnapPoints([0.5, 0.5])).toThrow(RangeError);
  expect(() => resolvePersistentSheetSnapPoints([0.6, 0.4])).toThrow(RangeError);
  expect(() => resolvePersistentSheetSnapPoints([0])).toThrow(RangeError);
  expect(() => resolvePersistentSheetSnapPoints([1.2])).toThrow(RangeError);
  expect(() => resolvePersistentSheetSnapPoints([{ points: 200 }, { points: 100 }])).toThrow(RangeError);
  expect(() => resolvePersistentSheetSnapPoints([{ points: Number.NaN }])).toThrow(RangeError);
});

test("requires one spoken label per detent", () => {
  expect(() => assertPersistentSheetLabels(3, ["Collapsed", "Full height"])).toThrow(RangeError);
  expect(() => assertPersistentSheetLabels(2, ["Collapsed", "Full height"])).not.toThrow();
});

test("clamps indexes and maps native reasons", () => {
  expect(clampPersistentSheetIndex(5, 3)).toBe(2);
  expect(clampPersistentSheetIndex(-1, 3)).toBe(0);
  expect(clampPersistentSheetIndex(Number.NaN, 3)).toBe(0);
  expect(persistentSheetReason("scrim")).toBe("scrim");
  expect(persistentSheetReason("keyboard")).toBe("keyboard");
  expect(persistentSheetReason("something-new")).toBe("drag");
});

function setup(options: PersistentSheetOptions) {
  const current = { ...options };
  let syncs = 0;
  const model = createPersistentSheetModel(() => current, () => {
    syncs += 1;
  });
  return { current, model, syncs: () => syncs };
}

test("an uncontrolled sheet takes drags and commands, with their source and reason", () => {
  const changes: string[] = [];
  const { model } = setup({
    defaultValue: 1,
    onValueChange: (index, details) => changes.push(`${index}:${details.source}:${details.reason}`),
  });
  expect(model.actions.expand()).toBe("unavailable");
  const unmount = model.mount();
  expect(model.read()).toBe(1);
  expect(model.nativeChange(2, "drag")).toBe("accepted");
  expect(model.read()).toBe(2);
  expect(model.actions.collapse("agent")).toBe("accepted");
  expect(model.nativeChange(1, "handle")).toBe("accepted");
  expect(model.actions.snapTo(1)).toBe("accepted");
  expect(changes).toEqual(["2:user:drag", "0:agent:command", "1:user:handle"]);
  unmount();
  expect(model.actions.snapTo(0)).toBe("unavailable");
});

test("a controlled sheet requests, and a declined native move returns the sheet", () => {
  const { current, model, syncs } = setup({
    value: 0,
    onValueChange(index, details) {
      if (details.reason === "scrim") details.preventDefault();
    },
  });
  model.mount();
  expect(model.nativeChange(2, "drag")).toBe("requested");
  expect(model.read()).toBe(0);
  current.value = 2;
  expect(model.read()).toBe(2);
  expect(model.nativeChange(1, "scrim")).toBe("refused");
  expect(syncs()).toBe(1);
  expect(model.read()).toBe(2);
});

test("a disabled sheet keeps the person's moves out but still takes commands", () => {
  const changes: string[] = [];
  const { current, model, syncs } = setup({
    disabled: true,
    onValueChange: (index, details) => changes.push(`${index}:${details.reason}`),
  });
  model.mount();
  expect(model.nativeChange(1, "escape")).toBe("disabled");
  expect(syncs()).toBe(1);
  expect(model.actions.expand("api")).toBe("accepted");
  expect(model.read()).toBe(2);
  current.disabled = false;
  expect(model.nativeChange(0, "escape")).toBe("accepted");
  expect(changes).toEqual(["2:command", "0:escape"]);
});

test("refuses indexes outside the snap points and counts custom snap points", () => {
  const { model } = setup({ snapPoints: [0.3, 1] });
  model.mount();
  expect(model.count()).toBe(2);
  expect(model.actions.snapTo(2)).toBe("refused");
  expect(model.actions.snapTo(0.5)).toBe("refused");
  expect(model.actions.expand()).toBe("accepted");
  expect(model.read()).toBe(1);
  expect(model.actions.expand()).toBe("accepted");
});
