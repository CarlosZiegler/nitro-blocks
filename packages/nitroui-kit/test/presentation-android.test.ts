import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = (name: string) =>
  readFileSync(
    new URL(
      `../android/src/main/java/com/margelo/nitro/uikit/presentation/${name}.kt`,
      import.meta.url,
    ),
    "utf8",
  );

test("the custom Dialog forwards the layout frame to the hosted content", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toMatch(/override fun setFrame\(frame: Frame\)/);
  expect(dialog).toMatch(/content\.layoutParams = FrameLayout\.LayoutParams/);
});

test("Dialog defers presentation while the activity is finishing or the fragment state is saved", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toMatch(/activity\.isFinishing[^\n]*manager\.isStateSaved/);
  expect(dialog).toContain("onWindowFocusChanged");
});

test("Dialog restores accessibility focus to the trigger in touch mode", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toContain("if (anchor.isInTouchMode) trigger ?: focused");
  expect(dialog).toContain(
    "performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS",
  );
});

test("Select marks each recycled native option view enabled or disabled", () => {
  const select = source("HybridNativeSelect");
  expect(select).toMatch(/override fun getView[\s\S]*?row\.isEnabled = isEnabled\(position\)/);
});

test("DatePicker lets year, month, and day spinners move independently and enforces bounds only on confirm", () => {
  const datePicker = source("HybridNativeDatePicker");
  expect(datePicker).toContain("defaultMinimum = chooser.datePicker.minDate");
  expect(datePicker).toContain("defaultMaximum = chooser.datePicker.maxDate");
  // Combined min/max on the DatePicker is restored to the platform defaults so the wheels
  // never snap when the user only wanted to change one spinner.
  expect(datePicker).toContain("picker.minDate = defaultMinimum");
  expect(datePicker).toContain("picker.maxDate = defaultMaximum");
  // Bounds live in a dedicated inBounds helper that gates the positive button.
  expect(datePicker).toMatch(/private fun inBounds\(date: LocalDate\): Boolean/);
  expect(datePicker).toContain("isEnabled = !disabled && inBounds(date)");
  expect(datePicker).not.toContain("9999-12-31");
});

test("Select, Menu and DatePicker register native intrinsic measurement", () => {
  for (const host of ["HybridNativeSelect", "HybridNativeMenu", "HybridNativeDatePicker"]) {
    expect(source(host)).toContain("measuredPresentationButton(button)");
  }
  expect(source("PresentationButton")).toContain("LayoutNode.Measure");
});

test("the custom Dialog draws its own fixed overlay and animates it with the panel", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toContain("clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)");
  expect(dialog).toContain("setWindowAnimations(0)");
  expect(dialog).toMatch(/class DialogPanelArea[\s\S]*?addView\(content, LayoutParams\(0, 0, Gravity\.CENTER\)\)/);
  expect(dialog).toMatch(/addView\(scrimView[^\n]*\n\s*addView\(panel/);
  expect(dialog).toMatch(/overlay\?\.progress = progress/);
  expect(dialog).toMatch(/if \(dismissing && spring\.isRunning\) \{\s*dismissing = false\s*animateIn\(\)/);
  expect(dialog).toContain("dialog.back = { runCatching { onCancel?.callSync(DismissReason.ESCAPE) } }");
  const scrim = source("PresentationScrim");
  expect(scrim).toContain("IMPORTANT_FOR_ACCESSIBILITY_NO");
  expect(scrim).toMatch(/style == ScrimStyle\.BLUR && !blurring -> fallback/);
});

test("the Dialog blur belongs to its own window and never to the app's views", () => {
  const scrim = source("PresentationScrim");
  expect(scrim).not.toContain("RenderEffect");
  expect(scrim).not.toContain("android.R.id.content");
  expect(scrim).toContain("FLAG_BLUR_BEHIND");
  expect(scrim).toContain("blurBehindRadius = value");
  expect(scrim).toContain("isCrossWindowBlurEnabled");
  expect(scrim).toContain("removeCrossWindowBlurEnabledListener");
  expect(source("HybridNativeDialog")).toContain("scrimIntensity, current?.window)");
});

test("the Dialog panel keeps clear of the system bars and the keyboard while the overlay fills the window", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toMatch(/addView\(scrimView, FrameLayout\.LayoutParams\(ViewGroup\.LayoutParams\.MATCH_PARENT, ViewGroup\.LayoutParams\.MATCH_PARENT\)\)/);
  expect(dialog).toMatch(/setOnApplyWindowInsetsListener \{ view, insets ->[\s\S]*?view\.setPadding\(left, top, right, bottom\)/);
  expect(dialog).toContain("WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()");
  expect(dialog).toContain("maxOf(bars.bottom, ime.bottom)");
});

test("a platform dialog reports an outside touch as overlay and Back as escape", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toContain("val reason = if (touchedOutside) DismissReason.OVERLAY else DismissReason.ESCAPE");
  expect(dialog).toMatch(/event\.x < 0 \|\| event\.y < 0 \|\| event\.x > view\.width \|\| event\.y > view\.height/);
});

test("a dialog fragment restored after a configuration change never shows a window of its own", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toMatch(/override fun onCreate\(savedInstanceState: Bundle\?\) \{[\s\S]*?if \(ownedDialog == null\) \{\s*showsDialog = false\s*parentFragmentManager\.beginTransaction\(\)\.remove\(this\)\.commitAllowingStateLoss\(\)/);
});
