import { expect, test } from "bun:test";

const swift = (family: string) =>
  Bun.file(new URL(`../ios/selection/HybridNative${family}.swift`, import.meta.url)).text();
const kotlin = (family: string) =>
  Bun.file(
    new URL(
      `../android/src/main/java/com/margelo/nitro/uikit/selection/${family}.kt`,
      import.meta.url,
    ),
  ).text();
const component = (family: string) =>
  Bun.file(new URL(`../src/components/${family}/${family}.tsx`, import.meta.url)).text();

// These boundary checks cover native attributes and callback wiring that the
// Hermes harness cannot inspect. The layout harness and simulator AX captures
// exercise the rendered controls.
test("UIKit radio rows opt out of system selection paint and carry the spoken hint", async () => {
  const radio = await swift("RadioGroup");
  expect(radio).not.toContain("UIButton(type: .system)");
  expect(radio).toContain("button.accessibilityHint = hint");
});

test("segmented titles supply an explicit disabled color on both platforms", async () => {
  expect(await swift("SegmentedControl")).toMatch(
    /setTitleTextAttributes\([^\n]+for: \.disabled\)/,
  );
  expect(await kotlin("HybridNativeSegmentedControl")).toContain(
    "button.setTextColor(selectionEnabledTint(tint))",
  );
});

test("Android measurement skips density conversion for unconstrained axes", async () => {
  const radio = await kotlin("HybridNativeRadioGroup");
  expect(radio).toContain("selectionMeasure(group)");
  const measure = await kotlin("SelectionSupport");
  expect(measure).toMatch(
    /mode == 0[^\n]*return View.MeasureSpec.makeMeasureSpec\(0, View.MeasureSpec.UNSPECIFIED\)/,
  );
});

test("tonal Switch pairs the active track with its foreground and demonstrates the on state", async () => {
  expect(await component("switch")).toContain("colors.accentForeground");
  const demo = await Bun.file(
    new URL("../../../apps/example/src/demos/switch.tsx", import.meta.url),
  ).text();
  expect(demo).toMatch(/variant="tonal"\s+defaultValue/);
});

test("UIKit starts the range interaction before its tracking hook can emit valueChanged", async () => {
  const slider = await swift("Slider");
  expect(slider).toMatch(
    /start\?\(\)[\s\S]*super\.beginTracking[\s\S]*if !tracks \{ end\?\(false\) \}/,
  );
});

test("fine-stepped range drags snap natively and dispatch one final update without blocking", async () => {
  const ios = await swift("RangeSlider");
  const android = await kotlin("HybridNativeRangeSlider");
  const iosMove = ios.split("private func updateActiveThumb")[1]?.split("// MARK: - Accessibility")[0];
  expect(iosMove).toContain("snapNormalized(raw)");
  // Moves only reach JS when the owner opted into live drag reports.
  expect(iosMove?.match(/\bonChange\?/g)).toHaveLength(1);
  expect(iosMove).toMatch(/if liveDrag \{[^}]*onChange\?\(/);
  expect(iosMove).not.toMatch(/\bemitChange/);
  expect(ios).toMatch(/if completed && .* \{\n\s*onChange\?/);
  expect(ios).toContain("onChange?.callAndForget");

  expect(android).toContain("applyGestureSnap");
  expect(android).toMatch(/if \(slider.handlingTouch\) \{\s*hasPendingTouchChange = true/);
  expect(android).toMatch(/if \(liveDrag\) emitChange\(pendingLow, pendingHigh, thumb, fromTouch = true\)/);
  expect(android).toContain("slider.labelBehavior = LabelFormatter.LABEL_GONE");
  expect(android).toMatch(/if \(completed && hasPendingTouchChange\) \{\s*emitChange/);
  expect(android).toContain("onChange?.callAndForget");
  expect(android).toContain("if (touching) return");
  expect(android).not.toContain("stepSize");
});

test("Android Slider bounds native writes and forwards absolute user progress", async () => {
  const slider = await kotlin("HybridNativeSlider");
  expect(slider).toContain("position.toFloat().coerceIn(0f, 1f)");
  expect(slider).not.toContain("position > renderedPosition");
  expect(slider).toContain("onChange?.callSync(position.toDouble(), slider.handlingTouch)");
});

test("Android selection groups have labels and widgets expose accessibility hints", async () => {
  for (const family of ["RadioGroup", "SegmentedControl"]) {
    const source = await kotlin(`HybridNative${family}`);
    expect(source).toContain("group.contentDescription = value");
    expect(source).not.toContain("setAccessibilityPaneTitle");
  }
  for (const family of ["Checkbox", "Switch", "RadioGroup"]) {
    const source = await kotlin(`HybridNative${family}`);
    expect(source).toContain("selectionHint(");
    expect(source).not.toContain("tooltipText");
  }
  expect(await kotlin("SelectionSupport")).toContain("info.hintText = hint()");
});

test("native RadioGroup rows apply paint from their item styles", async () => {
  for (const field of ["background", "borderColor", "cornerRadius", "opacity"]) {
    expect(await swift("RadioGroup")).toContain(`choice.${field}`);
    expect(await kotlin("HybridNativeRadioGroup")).toContain(`choice.${field}`);
  }
});

test("UIKit Stepper reports step direction through a center pivot instead of trusting UIKit wrap", async () => {
  const stepper = await swift("Stepper");
  expect(stepper).toContain("view.control.wraps = false");
  expect(stepper).toContain("let increment = delta > 0");
  expect(stepper).toContain("self.onChange?.callSync(increment)");
  const stepperSource = await component("stepper");
  expect(stepperSource).toContain('activate(increment, false)');
  expect(stepperSource).toContain('if (fromTouch &&');
  expect(stepperSource).toContain('onActivateWithOrigin={decrement}');
  expect(stepperSource).toContain('onActivateWithOrigin={increment}');
});

test("native Sliders forward raw positions and distinguish touch from non-touch input", async () => {
  const iosSlider = await swift("Slider");
  const androidSlider = await kotlin("HybridNativeSlider");
  expect(iosSlider).toContain("onChange?.callSync((Double(self.view.value), self.dragging))");
  expect(androidSlider).toContain("event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)");
  expect(androidSlider).toMatch(/if \(touching \|\| disabled\) return\s+touching = true/);
  const sliderSource = await component("slider");
  expect(sliderSource).toMatch(/if \(\s*fromTouch &&\s*range.step !== undefined/);
});
