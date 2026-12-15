import { describe, expect, test } from "bun:test";
import type { KeypadDigit } from "../src/components/keypad/primitive";
import {
  createPasscodeEntry,
  passcodeLength,
  remainingLockSeconds,
} from "../src/components/passcode-lock/primitive";

describe("Passcode entry", () => {
  test("counts filled positions and compares confirmation without a digit string", () => {
    const entry = createPasscodeEntry(4);
    const digits: KeypadDigit[] = [0, 3, 5, 8];
    digits.forEach(entry.digit);
    expect(entry.filled).toBe(4);
    expect(entry.digit(6)).toBe(false);
    entry.stage();
    expect(entry.filled).toBe(0);
    [0, 3, 5, 9].forEach((digit) => entry.digit(digit as KeypadDigit));
    expect(entry.matches()).toBe(false);
    expect(entry.delete()).toBe(true);
    entry.digit(8);
    expect(entry.matches()).toBe(true);
    const borrowed = entry.take();
    expect([...borrowed]).toEqual(digits);
    entry.reset();
    expect(entry.filled).toBe(0);
    expect(entry.matches()).toBe(false);
  });

  test("clamps length and rounds a wall-clock lockout upward", () => {
    expect([passcodeLength(2), passcodeLength(18), passcodeLength(NaN)]).toEqual([4, 12, 6]);
    expect(remainingLockSeconds(10_000, 8001)).toBe(2);
    expect(remainingLockSeconds(10_000, 10_001)).toBe(0);
  });
});
