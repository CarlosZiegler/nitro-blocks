import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const source = (name: string) =>
  readFileSync(new URL(`../ios/presentation/${name}.swift`, import.meta.url), "utf8");

test("detaching a presenting host starts native dismissal before its owner can be released", () => {
  for (const host of ["HybridNativeDialog", "HybridNativeSelect", "HybridNativeDatePicker"]) {
    expect(source(host)).toMatch(/window == nil \{ self\.close\(animated: false\) \}/);
  }
});

test("system alerts mark dismissal in progress before dispatching actions", () => {
  expect(source("HybridNativeDialog")).toContain("presentation?.performSystemAction");
  expect(source("NativePresentation")).toMatch(
    /func performSystemAction[\s\S]*?guard !ending else \{ return \}\s*ending = true\s*action\(\)/,
  );
  expect(source("NativePresentation")).toMatch(
    /func dismiss[\s\S]*?guard !ending else \{ return \}/,
  );
});

test("hardware and accessibility Escape reach the same cancellation handler", () => {
  expect(source("HybridNativeDialog")).toContain(
    "DialogContentController: CancellablePresentation",
  );
  expect(source("PickerPresentation")).toContain("PickerPresentation: CancellablePresentation");
  const presentation = source("NativePresentation");
  expect(presentation).toMatch(/UIKeyCommand\(input: UIKeyCommand\.inputEscape/);
  expect(presentation).toMatch(/override func pressesBegan[\s\S]*?keyCode != \.keyboardEscape/);
  expect(presentation).toMatch(/backdrop\.escape = \{[^\n]*?onCancel\?\(\)/);
  expect(presentation).toMatch(/accessibilityPerformEscape\(\) -> Bool \{\s*onCancel\?\(\)/);
});

test("Menu defers animator-free dismissal and returns focus after its action sheet closes", () => {
  const menu = source("HybridNativeMenu");
  expect(menu).toMatch(
    /animator\.addCompletion\(finish\)[\s\S]*?DispatchQueue\.main\.async\(execute: finish\)/,
  );
  expect(menu).toMatch(/func finishActionSheet[\s\S]*?button\.restorePresentationFocus\(\)/);
});

test("the custom Dialog's overlay is a fixed layer that fades with the panel on one spring", () => {
  const dialog = source("HybridNativeDialog");
  // UIKit's cover-vertical transition moved the whole controller view, overlay included.
  expect(dialog).toMatch(/animatePresentation && !\(controller is OwnedTransition\)/);
  expect(dialog).toContain("DialogContentController: CancellablePresentation, OwnedTransition");
  expect(dialog).toMatch(/view\.addSubview\(scrim\)\s*view\.addSubview\(content\)/);
  expect(dialog).toMatch(/scrim\.progress = progress/);
  expect(dialog).not.toMatch(/scrim\.transform|view\.transform/);
  expect(dialog).toContain("session.resume()");
  const presentation = source("NativePresentation");
  expect(presentation).toMatch(/presenter\.dismiss\(animated: animated && owned == nil/);
  expect(presentation).toMatch(/func resume\(\) -> Bool/);
  const scrim = source("PresentationScrim");
  expect(scrim).toContain("accessibilityElementsHidden = true");
  expect(scrim).toMatch(/Retargeting keeps the\s*\n\/\/\/ current value and velocity/);
});

test("Dialog reports why the platform dismissed it", () => {
  const dialog = source("HybridNativeDialog");
  expect(dialog).toContain("onCancel?.callSync(.escape)");
  expect(dialog).toContain("onCancel?.callSync(.overlay)");
  expect(dialog).toContain("onCancel?.callSync(.cancel)");
  expect(dialog).toMatch(/guard let self, self\.dismissOnScrimPress/);
});

test("a Dialog unmounted during its exit never leaves its controller presented", () => {
  const presentation = source("NativePresentation");
  // The session keeps itself until the exit completes, whatever happens to the host.
  expect(presentation).toMatch(/owned\.animateOut \{ \[self\] in\s*guard ending else \{ return \}\s*finishPresentation\(\)/);
  // A dismissal without animation during an exit (unmount, route change) finishes it now.
  expect(presentation).toMatch(/if ending \{[\s\S]*?if !animated, let owned = controller as\? OwnedTransition, owned\.isLeaving \{ owned\.finishExit\(\) \}/);
  const dialog = source("HybridNativeDialog");
  expect(dialog).toMatch(/func finishExit\(\) \{\s*spring\.set\(0\)\s*completeExit\(\)/);
  expect(dialog).toMatch(/deinit \{[\s\S]*?presentation\?\.dismiss\(animated: false\)/);
  expect(dialog).toMatch(/if self\.anchor\.window == nil \{ self\.close\(animated: false\) \}/);
});
