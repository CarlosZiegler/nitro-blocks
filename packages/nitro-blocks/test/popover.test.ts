import { expect, test } from "bun:test";
import { popoverPrimitive } from "../src/components/popover/primitive";
import type { SettleChange } from "../src/core/use-settle-change";
import { createOverlayController, type OverlayOptions } from "../src/native/presentation/overlay-controller";

const settle: SettleChange = async (status, next, read) => {
  if (status !== "requested") return status;
  await Promise.resolve();
  return read() === next ? "accepted" : "refused";
};

test("reports controlled open requests until the owner commits or vetoes them", () => {
  let open = false;
  const visibility = createOverlayController(() => ({
    open,
    onOpenChange(_, details) {
      if (details.source === "user") details.preventDefault();
    },
  }), settle, () => {});
  const unmount = visibility.mount();
  const controller = popoverPrimitive.createApi();
  const detach = controller.attach({ ...visibility, press: () => "unavailable" });
  expect(controller.current?.open("user")).toBe("refused");
  expect(controller.current?.open("agent")).toBe("requested");
  expect(visibility.read()).toBe(false);
  open = true;
  expect(controller.current?.open("agent")).toBe("accepted");
  expect(controller.current?.close()).toBe("requested");
  unmount();
  expect(controller.current?.open()).toBe("unavailable");
  detach();
  expect(controller.current).toBeUndefined();
});

test("changes uncontrolled visibility once and only provides touch feedback on opening", () => {
  const changes: string[] = [];
  let touch = 0;
  let renders = 0;
  const options: OverlayOptions = {
    disabled: true,
    onOpenChange: (open, { source }) => { changes.push(`${open}:${source}`); },
  };
  const visibility = createOverlayController(
    () => options, settle, () => { touch += 1; },
  );
  const unsubscribe = visibility.snapshot.subscribe(() => { renders += 1; });
  visibility.mount();
  expect(visibility.open("user")).toBe("disabled");
  options.disabled = false;
  expect(visibility.open("api")).toBe("accepted");
  expect(visibility.open("user")).toBe("accepted");
  expect(visibility.close("agent")).toBe("accepted");
  expect(visibility.open("user")).toBe("accepted");
  expect(changes).toEqual(["true:api", "false:agent", "true:user"]);
  expect(touch).toBe(1);
  expect(renders).toBe(3);
  unsubscribe();
});

test("controlled overlay touch feedback waits for an accepted commit", async () => {
  let touch = 0;
  const options: OverlayOptions = { open: false };
  const visibility = createOverlayController(() => options, settle, () => { touch += 1; });
  visibility.mount();
  expect(visibility.open("user")).toBe("requested");
  await Promise.resolve();
  await Promise.resolve();
  expect(touch).toBe(0);

  expect(visibility.open("agent")).toBe("requested");
  options.open = true;
  await Promise.resolve();
  expect(touch).toBe(0);

  options.open = false;
  options.onOpenChange = (_, details) => details.preventDefault();
  expect(visibility.open("user")).toBe("refused");
  options.onOpenChange = undefined;

  expect(visibility.open("user")).toBe("requested");
  expect(visibility.open("user")).toBe("requested");
  expect(touch).toBe(0);
  options.open = true;
  await Promise.resolve();
  await Promise.resolve();
  expect(visibility.open("user")).toBe("accepted");
  expect(touch).toBe(1);
});

test("a failed controlled settlement does not silence later touch feedback", async () => {
  let touch = 0;
  let fail = true;
  const options: OverlayOptions = { open: false };
  const flaky: SettleChange = async (status, next, read) => {
    if (fail) throw new Error("settlement failed");
    return settle(status, next, read);
  };
  const visibility = createOverlayController(() => options, flaky, () => { touch += 1; });
  visibility.mount();
  expect(visibility.open("user")).toBe("requested");
  await new Promise((resolve) => setTimeout(resolve, 0));
  fail = false;
  expect(visibility.open("user")).toBe("requested");
  options.open = true;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(touch).toBe(1);
});
