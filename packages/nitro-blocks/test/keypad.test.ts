import { expect, test } from "bun:test";
import { isKeypadKey } from "../src/components/keypad/primitive";

test("rejects fractional and invalid keypad keys", () => {
  expect([0, 9, "decimal", "backspace", "biometric"].every(isKeypadKey)).toBe(true);
  expect([-1, 10, "1", 1.5, Infinity, undefined].some(isKeypadKey)).toBe(false);
});
