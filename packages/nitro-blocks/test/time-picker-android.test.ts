import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

test("the Android inline time picker uses the same seconds wheels as the wheels variant", () => {
  const host = readFileSync(
    new URL("../android/src/main/java/com/margelo/nitro/uikit/datetime/HybridNativeTimePicker.kt", import.meta.url),
    "utf8",
  );
  expect(host).toMatch(/usesWheels = variant == "wheels" \|\| \(variant == "inline" && seconds\)/);
  expect(host).toMatch(/usesWheels -> TimeWheelsView[\s\S]*?wheels\.changed = \{ reportWheels\(wheels\) \}/);
});
