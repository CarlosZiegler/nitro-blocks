import { expect, test } from "bun:test";

const swift = () =>
  Bun.file(new URL("../ios/collections/HybridNativeSwipeActions.swift", import.meta.url)).text();
const kotlin = () =>
  Bun.file(
    new URL(
      "../android/src/main/java/com/margelo/nitro/uikit/collections/HybridNativeSwipeActions.kt",
      import.meta.url,
    ),
  ).text();

test("Android swipe group measures plain trays without a ViewState cast", async () => {
  const source = await kotlin();
  expect(source).toContain("override fun onMeasure");
  expect(source).toContain("contentContainer.tag = state");
  expect(source).toContain("leadingTray.measure");
});

test("iOS pan gate overrides UIView.gestureRecognizerShouldBegin", async () => {
  const source = await swift();
  expect(source).toContain(
    "override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool",
  );
});

test("iOS custom swipe actions attach to the focused content, not only the container", async () => {
  const source = await swift();
  expect(source).toContain("override func accessibilityElementCount()");
  expect(source).toContain("override func accessibilityElement(at index: Int)");
  expect(source).toContain("refreshFocusedAccessibilityActions()");
  expect(source).toContain("element.accessibilityElements");
  expect(source).toContain("host.accessibilityCustomActions = (existing ?? []) + actions");
  expect(source).toContain("!stamp.actions.contains { $0 === action }");
});

test("full swipe settles when the action neither closes nor collapses", async () => {
  const ios = await swift();
  const android = await kotlin();
  for (const source of [ios, android]) {
    expect(source).toContain("settleGeneration");
    expect(source).toContain("finishFullSwipe");
  }
  expect(ios).toContain("if !isCollapsed && settleGeneration == generation");
  expect(android).toContain("if (!collapsed && settleGeneration == generation)");
});

test("action trays keep a 44-point slot instead of splitting the 82 percent cap", async () => {
  const ios = await swift();
  const android = await kotlin();
  for (const source of [ios, android]) {
    expect(source).toContain("planSwipeActionSlots");
    expect(source).toContain("visibleCount");
    expect(source).not.toContain("return min(count * actionWidth, bounds.width * 0.82)");
    expect(source).not.toContain("return min(count * actionWidthDp.toFloat() * density, width * 0.82f)");
  }
});

test("overflow reserves one slot and routes menu selections through native action handling", async () => {
  const ios = await swift();
  const android = await kotlin();
  expect(ios).toContain("UIDeferredMenuElement.uncached");
  expect(ios).toContain("actions.dropFirst(max(0, visible - 1))");
  expect(ios).toContain('self.invokeAction(current, trigger: "tap", edge: edge)');
  expect(android).toContain("PopupMenu(context, anchor)");
  expect(android).toContain("actions.drop(max(0, slots - 1))");
  expect(android).toContain('invokeAction(hidden[item.itemId], "tap", edge)');
});

test("Android collapse uses the renderer's row layout and resets against current props", async () => {
  const source = await kotlin();
  const component = await Bun.file(
    new URL("../src/components/swipe-actions/swipe-actions.tsx", import.meta.url),
  ).text();
  expect(source).not.toMatch(/setFrame\(|layoutParams|ChangeBounds/);
  expect(source).toContain("if (!cancelled && collapsed) notifyCollapseComplete(actionId)");
  expect(component).toContain("setAndroidLayoutCollapsed(false)");
  expect(component).toMatch(/\.\.\.props.layout,\s*\.\.\.\(androidLayoutCollapsed \? \{ height: 0/);
});
