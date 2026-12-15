import { expect, test } from "bun:test";
import {
  civilTime,
  clampTime,
  formatTime,
  hourCycleFor,
  initialTime,
  isCivilTime,
  nearestTime,
  normalizeTime,
  snapToInterval,
  timeInBounds,
} from "../src/components/time-picker/primitive";

const t = civilTime;

test("validates wall-clock times with and without seconds", () => {
  expect(isCivilTime("00:00")).toBe(true);
  expect(isCivilTime("23:59:59")).toBe(true);
  for (const invalid of ["24:00", "9:30", "12:60", "12:30:60", "12:30Z", 1230]) expect(isCivilTime(invalid)).toBe(false);
  expect(() => civilTime("25:00")).toThrow(RangeError);
  expect(normalizeTime("09:30:15", false)).toBe(t("09:30"));
  expect(normalizeTime("09:30:15", true)).toBe(t("09:30:15"));
});

test("snaps to the minute interval across midnight and keeps seconds when shown", () => {
  expect(snapToInterval(t("09:07"), 15)).toBe(t("09:00"));
  expect(snapToInterval(t("09:08"), 15)).toBe(t("09:15"));
  expect(snapToInterval(t("23:58"), 5)).toBe(t("00:00"));
  expect(snapToInterval(t("09:07:40"), 1)).toBe(t("09:08"));
  expect(snapToInterval(t("00:06:30"), 5, true)).toBe(t("00:05:30"));
});

test("bounds are inclusive and clamp keeps the picker inside them", () => {
  const bounds = { minimum: t("08:00"), maximum: t("18:00") };
  expect(timeInBounds(t("08:00"), bounds)).toBe(true);
  expect(timeInBounds(t("18:00:01"), bounds)).toBe(false);
  expect(clampTime(t("07:59"), bounds)).toBe(t("08:00"));
  expect(clampTime(t("19:00"), bounds)).toBe(t("18:00"));
  expect(() => clampTime(t("10:00"), { minimum: t("18:00"), maximum: t("08:00") })).toThrow(RangeError);
  expect(initialTime(new Date(2026, 0, 1, 22, 7), 15, bounds)).toBe(t("18:00"));
  expect(initialTime(new Date(2026, 0, 1, 9, 7), 15, bounds)).toBe(t("09:00"));
});

test("bounded time choices respect both the interval and seconds precision", () => {
  const bounds = { minimum: t("08:07"), maximum: t("18:07") };
  expect(initialTime(new Date(2026, 0, 1, 7), 15, bounds)).toBe(t("08:15"));
  expect(nearestTime(t("18:35"), 15, bounds, false)).toBe(t("18:00"));
  expect(nearestTime(t("23:59"), 15, { minimum: t("08:07") }, false)).toBe(t("23:45"));
  expect(nearestTime(t("08:16"), 15, { minimum: t("08:15:01") }, false)).toBe(t("08:30"));
  expect(nearestTime(t("08:15:05"), 15, { minimum: t("08:15:20") }, true)).toBe(t("08:15:20"));
  expect(nearestTime(t("08:30:55"), 15, { maximum: t("08:30:45") }, true)).toBe(t("08:30:45"));
  expect(nearestTime(t("08:15"), 15, { minimum: t("08:01"), maximum: t("08:14:59") }, true)).toBeNull();
  expect(nearestTime(t("08:15"), 15, { minimum: t("08:15:01"), maximum: t("08:15:59") }, false)).toBeNull();
});

test("hour cycle and formatting follow the locale, with a fallback without Intl", () => {
  expect(hourCycleFor("en-US")).toBe("h12");
  expect(hourCycleFor("de-DE")).toBe("h23");
  expect(hourCycleFor("pt-BR")).toBe("h23");
  expect(formatTime(t("14:30"), "en-US", "h12", false)).toBe("2:30 PM");
  expect(formatTime(t("14:30"), "de-DE", "h23", false)).toBe("14:30");
  expect(formatTime(t("14:30:05"), "fr-FR", "h23", true)).toBe("14:30:05");
  const original = globalThis.Intl;
  try {
    (globalThis as { Intl?: typeof Intl }).Intl = undefined;
    expect(hourCycleFor("en-US")).toBe("h12");
    expect(hourCycleFor("fr-FR")).toBe("h23");
    expect(formatTime(t("00:05"), "en-US", "h12", false, ["vorm.", "nachm."])).toBe("12:05 vorm.");
    expect(formatTime(t("07:05:09"), "de-DE", "h23", true)).toBe("07:05:09");
  } finally {
    (globalThis as { Intl?: typeof Intl }).Intl = original;
  }
});
