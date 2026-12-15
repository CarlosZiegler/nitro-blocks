import { afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeHosts, takeNativeCalls } = await compileForRenderTest<{
  ListRow: typeof import("../src/components/list-row").ListRow;
}>(`
  export { ListRow } from "../src/components/list-row";
`);
const { ListRow } = components;

type RowHost = { role?: string; onActivateWithOrigin?: (fromTouch: boolean) => void };
const rowHost = (role: string) =>
  (nativeHosts("KitSemantics") as RowHost[]).find((host) => host.role === role);

afterEach(() => render(null));

test("a row plays its impact only for a physical touch", () => {
  const presses: string[] = [];
  render(createElement(ListRow.Root, { label: "Wi-Fi", onPress: (details: { source: string }) => presses.push(details.source) }));
  takeNativeCalls();
  const host = rowHost("button");
  flush(() => host?.onActivateWithOrigin?.(true));
  expect(takeNativeCalls()).toEqual(["impact:light"]);
  // VoiceOver activation: the same press, without a vibration.
  flush(() => host?.onActivateWithOrigin?.(false));
  expect(takeNativeCalls()).toEqual([]);
  expect(presses).toEqual(["user", "user"]);
});

test("a choice row ticks once for a touch and stays silent for assistive activation", () => {
  render(createElement(ListRow.Root, { label: "Small", variant: "choice" }));
  takeNativeCalls();
  flush(() => rowHost("radio")?.onActivateWithOrigin?.(false));
  expect(takeNativeCalls()).toEqual([]);
  render(null);
  render(createElement(ListRow.Root, { label: "Large", variant: "choice" }));
  takeNativeCalls();
  flush(() => rowHost("radio")?.onActivateWithOrigin?.(true));
  expect(takeNativeCalls()).toEqual(["selection"]);
});
