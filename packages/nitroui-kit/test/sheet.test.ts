import { expect, test } from "bun:test";
import { createSheetController } from "../src/components/sheet/controller";
import { sheetRouteOptions } from "../src/components/sheet/primitive";
import type { SettleChange } from "../src/core/use-settle-change";

const settle: SettleChange = async (status, next, read) => {
  if (status !== "requested") return status;
  await Promise.resolve();
  return read() === next ? "accepted" : "refused";
};

test("maps half, full and stepped presentations to NitroUI route options", () => {
  expect(sheetRouteOptions({ variant: "half" }).sheetAllowedDetents).toEqual([0.5]);
  expect(sheetRouteOptions({ variant: "full" }).sheetAllowedDetents).toEqual([1]);
  expect(
    sheetRouteOptions({ variant: "stepped", detents: [0.25, 0.6, 1], initial: "last" }),
  ).toEqual({
    headerShown: false,
    presentation: "modal",
    sheetAllowedDetents: [0.25, 0.6, 1],
    sheetInitialDetentIndex: "last",
    sheetGrabberVisible: false,
  });
});

test("rejects duplicate detents, invalid fractions and an initial index outside the range", () => {
  expect(() => sheetRouteOptions({ variant: "stepped", detents: [0.5, 0.5] })).toThrow(RangeError);
  expect(() => sheetRouteOptions({ variant: "stepped", detents: [0] })).toThrow(RangeError);
  expect(() => sheetRouteOptions({ variant: "stepped", detents: [1], initial: 1 })).toThrow(
    RangeError,
  );
});

test("keeps a controlled sheet closed on refusal and preserves source and cancellation", () => {
  let open = false;
  const changes: string[] = [];
  const route = {
    open: () => changes.push("route:open"),
    close: () => changes.push("route:close"),
  };
  let disabled = true;
  const controller = createSheetController(
    () => ({
      route,
      disabled,
      value: open,
      onValueChange(next, details) {
        changes.push(`${next}:${details.source}`);
        if (details.source === "user") details.preventDefault();
      },
    }),
    () => {},
    settle,
    () => {},
  );
  const unmount = controller.mount();
  expect(controller.api.open("agent")).toBe("disabled");
  disabled = false;
  expect(controller.api.open("user")).toBe("refused");
  expect(controller.api.open("agent")).toBe("requested");
  controller.sync(open);
  expect(changes).toEqual(["true:user", "true:agent"]);

  open = true;
  controller.sync(open);
  controller.nativeDismiss();
  controller.sync(open);
  expect(changes.slice(2)).toEqual(["route:open", "false:user", "route:open"]);
  expect(controller.api.close()).toBe("requested");
  open = false;
  controller.sync(open);
  expect(changes.slice(-2)).toEqual(["false:api", "route:close"]);

  open = true;
  controller.sync(open);
  unmount();
  controller.nativeDismiss();
  expect(changes.at(-1)).toBe("route:open");
});

test("controlled sheet gives touch feedback once after the owner commits open", async () => {
  let open = false;
  let touch = 0;
  let presentations = 0;
  const route = { open: () => { presentations += 1; }, close() {} };
  const controller = createSheetController(
    () => ({ value: open, route }), () => {}, settle, () => { touch += 1; },
  );
  controller.mount();
  expect(controller.api.open("user")).toBe("requested");
  expect(touch).toBe(0);
  open = true;
  controller.sync(open);
  await Promise.resolve();
  await Promise.resolve();
  expect(controller.api.open("user")).toBe("accepted");
  expect(touch).toBe(1);
  expect(presentations).toBe(1);
});
