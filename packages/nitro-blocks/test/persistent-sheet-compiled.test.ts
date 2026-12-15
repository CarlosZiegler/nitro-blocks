import { afterEach, beforeEach, expect, test } from "bun:test";
import { createElement, useState, type ReactNode } from "react";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps, nativeHosts, takeNativeCalls } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  PersistentSheet: typeof import("../src/components/persistent-sheet").PersistentSheet;
}>(`
  export { ThemeProvider } from "../src/theme";
  export { PersistentSheet } from "../src/components/persistent-sheet/persistent-sheet";
`);

const { ThemeProvider, PersistentSheet } = components;
/** Stands in for a floating control; the test renderer has no text instances. */
const LocateButton = () => null;
type RootProps = Partial<import("../src/components/persistent-sheet").PersistentSheetProps>;

function screen(props: RootProps = {}, reducedMotion = false): ReactNode {
  return createElement(
    ThemeProvider,
    { scheme: "light", reducedMotion },
    createElement(
      PersistentSheet.Root,
      {
        label: "Places",
        handleLabel: "Sheet grabber",
        detentLabels: ["Collapsed", "Half height", "Full height"],
        expandLabel: "Expand sheet",
        collapseLabel: "Collapse sheet",
        ...props,
      },
      createElement(PersistentSheet.Follow, null, createElement(LocateButton)),
      createElement(PersistentSheet.Scrim),
      createElement(PersistentSheet.Content, null, createElement(PersistentSheet.Handle)),
    ),
  );
}

const sheet = () => nativeProps("KitPersistentSheet", "Places");
const snap = (index: number, reason: string) =>
  flush(() => (sheet()?.onSnap as (index: number, reason: string) => void)(index, reason));

// The call log is shared with other test files; start each test from an empty one.
beforeEach(() => takeNativeCalls());

afterEach(() => {
  render(null);
  takeNativeCalls();
});

test("sends detents, spring tokens and labels to the native sheet and links its followers", () => {
  render(screen({ defaultValue: 1 }));
  const host = sheet();
  expect(host?.detents).toEqual([
    { fraction: 0, points: 120 },
    { fraction: 0.5, points: 0 },
    { fraction: 1, points: 0 },
  ]);
  expect(host?.springResponse).toBe(0.3);
  expect(host?.springDamping).toBe(0.86);
  expect(host?.reduceMotion).toBe(false);
  expect(host?.dragEnabled).toBe(true);
  expect(host?.expandOnKeyboard).toBe(true);
  expect(host?.onPosition).toBeUndefined();
  expect(takeNativeCalls()).toEqual(["snapTo:1:false"]);

  const followers = nativeHosts("KitSheetFollower");
  expect(followers.map((follower) => follower.effect)).toEqual(["ride", "scrim"]);
  expect(followers.every((follower) => follower.sheet !== undefined)).toBe(true);
  expect(followers[0]?.mirrorForRightToLeft).toBe(true);
  const handle = nativeProps("KitSheetHandle", "Sheet grabber");
  expect(handle?.detentLabels).toEqual(["Collapsed", "Half height", "Full height"]);
  expect(handle?.expandLabel).toBe("Expand sheet");
  expect(handle?.pressOpacity).toBe(0.7);
  expect(handle?.pressReleaseDuration).toBe(0.15);
  expect(handle?.sheet).toBe(followers[0]?.sheet);
});

test("reports native moves with their reason and returns the sheet when the owner declines", () => {
  const changes: string[] = [];
  function Owner() {
    const [value, setValue] = useState(0);
    return screen({
      value,
      onValueChange(index, details) {
        changes.push(`${index}:${details.source}:${details.reason}`);
        if (details.reason === "scrim") details.preventDefault();
        else setValue(index);
      },
    });
  }
  render(createElement(Owner));
  expect(takeNativeCalls()).toEqual(["snapTo:0:false"]);

  snap(2, "drag");
  // The owner took it and the native sheet is already there: nothing is sent back.
  expect(takeNativeCalls()).toEqual([]);

  snap(1, "scrim");
  expect(takeNativeCalls()).toEqual(["snapTo:2:true"]);
  expect(changes).toEqual(["2:user:drag", "1:user:scrim"]);
});

test("an owner that ignores a controlled move sends the sheet back after the render", async () => {
  render(screen({ value: 1, onValueChange() {} }));
  takeNativeCalls();
  snap(0, "escape");
  await Promise.resolve();
  flush(() => {});
  expect(takeNativeCalls()).toEqual(["snapTo:1:true"]);
});

test("plays one selection tick when a user changes detents with the handle or a drag", () => {
  render(screen());
  takeNativeCalls();
  snap(1, "handle");
  snap(2, "drag");
  snap(2, "drag");
  snap(1, "scrim");
  expect(takeNativeCalls()).toEqual(["selection", "selection"]);
});

test("reduced motion, disabled and the position callback reach the native sheet", () => {
  const positions: number[] = [];
  render(screen({ disabled: true, expandOnKeyboard: false, onPositionChange: (position) => positions.push(position.progress) }, true));
  const host = sheet();
  expect(host?.reduceMotion).toBe(true);
  expect(host?.dragEnabled).toBe(false);
  expect(host?.expandOnKeyboard).toBe(false);
  (host?.onPosition as (height: number, progress: number) => void)(300, 0.5);
  expect(positions).toEqual([0.5]);
});

test("a new controlled value reaches part styles in the same render", () => {
  const seen: number[] = [];
  const styles = { content: ({ state }: { state: { index: number } }) => (seen.push(state.index), {}) };
  render(screen({ value: 0, onValueChange() {}, styles }));
  seen.length = 0;
  render(screen({ value: 2, onValueChange() {}, styles }));
  expect(seen[0]).toBe(2);
});

test("keeps the uncontrolled detent in range when snap points change", () => {
  render(screen({ defaultValue: 2 }));
  expect(takeNativeCalls()).toEqual(["snapTo:2:false"]);
  render(screen({ snapPoints: [0.5, 1], detentLabels: ["Half height", "Full height"] }));
  expect(takeNativeCalls()).toEqual(["snapTo:1:true"]);
  render(screen());
  expect(takeNativeCalls()).toEqual([]);
});
