import { expect, test } from "bun:test";
import {
  civilDate,
  clampCivilDate,
  dateInBounds,
  formatCivilDate,
  isCivilDate,
} from "../src/components/date-picker/primitive";

test("validates Gregorian leap years and rejects timestamps and impossible days", () => {
  expect(isCivilDate("2000-02-29")).toBe(true);
  for (const invalid of [
    "1900-02-29",
    "2026-02-31",
    "2026-01-01T00:00:00Z",
    "0000-01-01",
    "2026-2-01",
    "2026-13-01",
  ]) {
    expect(isCivilDate(invalid)).toBe(false);
  }
  expect(() => civilDate("2026-02-30")).toThrow(RangeError);
});

test("bounds are inclusive and inverted ranges fail at the boundary", () => {
  const minimum = civilDate("2026-11-01");
  const maximum = civilDate("2026-11-30");
  const earlier = civilDate("2026-10-31");
  expect(dateInBounds(minimum, { minimum, maximum })).toBe(true);
  expect(dateInBounds(maximum, { minimum, maximum })).toBe(true);
  expect(dateInBounds(earlier, { minimum, maximum })).toBe(false);
  expect(clampCivilDate(earlier, { minimum, maximum })).toBe(minimum);
  expect(() => clampCivilDate(earlier, { minimum: maximum, maximum: minimum })).toThrow(RangeError);
});

test("formats the calendar day without applying the device time zone", () => {
  expect(formatCivilDate(civilDate("2026-11-01"), "en-US")).toBe("Nov 1, 2026");
  expect(formatCivilDate(civilDate("0001-12-31"), "en-US")).toBe("Dec 31, 1");
});

// Wheel behaviour (year-only and month-only changes, day clamping) runs on the native pickers in
// apps/example/__tests__/date-picker.harness.tsx on iOS and Android.
test("civil dates reject days past the month length, including leap years", () => {
  // 31 is invalid in short months and in February.
  expect(isCivilDate("2027-02-31")).toBe(false);
  expect(isCivilDate("2027-04-31")).toBe(false);
  expect(isCivilDate("2027-06-31")).toBe(false);
  expect(isCivilDate("2027-09-31")).toBe(false);
  expect(isCivilDate("2027-11-31")).toBe(false);
  // February 29 only exists in a leap year.
  expect(isCivilDate("2024-02-29")).toBe(true);
  expect(isCivilDate("2025-02-29")).toBe(false);
  expect(isCivilDate("2028-02-29")).toBe(true);
  // Century rule: 1900 is not a leap year, 2000 is.
  expect(isCivilDate("1900-02-29")).toBe(false);
  expect(isCivilDate("2000-02-29")).toBe(true);
});

test("dates a wheel can reach outside minimum/maximum are valid civil dates but out of bounds", () => {
  const minimum = civilDate("2026-12-01");
  const maximum = civilDate("2027-01-31");
  // Independent year change: Dec 15, 2026 -> Dec 15, 2027 is valid, just out of bounds.
  expect(isCivilDate("2027-12-15")).toBe(true);
  expect(dateInBounds(civilDate("2027-12-15"), { minimum, maximum })).toBe(false);
  // Independent month change: Dec 15, 2026 -> Jan 15, 2026 is valid, just out of bounds.
  expect(isCivilDate("2026-01-15")).toBe(true);
  expect(dateInBounds(civilDate("2026-01-15"), { minimum, maximum })).toBe(false);
  // In-bounds year/month moves keep the day.
  expect(dateInBounds(civilDate("2027-01-15"), { minimum, maximum })).toBe(true);
});
