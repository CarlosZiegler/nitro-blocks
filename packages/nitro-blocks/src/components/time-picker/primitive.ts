import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";

declare const civilTimeBrand: unique symbol;

/** A wall-clock time with no date or time zone: `HH:mm`, or `HH:mm:ss` with seconds. */
export type CivilTime = string & { readonly [civilTimeBrand]: true };
export type TimeBounds = { minimum?: CivilTime; maximum?: CivilTime };
export type HourCycle = "h12" | "h23";
export type TimePickerVariant = "field" | "compact" | "wheels" | "inline";
export type MinuteInterval = 1 | 2 | 3 | 4 | 5 | 6 | 10 | 12 | 15 | 20 | 30;

export const minuteIntervals: readonly MinuteInterval[] = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30];

export type TimePickerState = {
  open: boolean;
  disabled: boolean;
  variant: TimePickerVariant;
  value: CivilTime | null;
  draft: CivilTime | null;
};

export type TimePickerActions = {
  /** Presents the picker of a `field` time picker. The other variants are always open. */
  open(source?: ActionSource): ActionStatus;
  /** Sets the draft of a presented `field` picker, or commits the value of the other variants. */
  setTime(time: CivilTime, source?: ActionSource): Promise<ActionStatus>;
  confirm(source?: ActionSource): Promise<ActionStatus>;
  cancel(source?: ActionSource): ActionStatus;
};

export const timePickerPrimitive = definePrimitive<TimePickerState, TimePickerActions>()({
  parts: ["root", "label", "trigger", "value", "picker"],
});

export function isCivilTime(input: unknown): input is CivilTime {
  if (typeof input !== "string" || !/^\d{2}:\d{2}(:\d{2})?$/.test(input)) return false;
  const [hour, minute, second = 0] = input.split(":").map(Number);
  return hour! <= 23 && minute! <= 59 && second <= 59;
}

export function civilTime(input: string): CivilTime {
  if (!isCivilTime(input)) throw new RangeError("Expected a time in HH:mm or HH:mm:ss format.");
  return input;
}

/** Seconds since midnight. */
export function secondsOf(time: CivilTime): number {
  const [hour, minute, second = 0] = time.split(":").map(Number);
  return hour! * 3600 + minute! * 60 + second;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** A time from seconds since midnight, wrapped into one day. */
export function timeFromSeconds(total: number, seconds = false): CivilTime {
  const value = ((Math.round(total) % 86_400) + 86_400) % 86_400;
  const hour = Math.floor(value / 3600);
  const minute = Math.floor((value % 3600) / 60);
  const second = value % 60;
  return (seconds ? `${pad(hour)}:${pad(minute)}:${pad(second)}` : `${pad(hour)}:${pad(minute)}`) as CivilTime;
}

/** `HH:mm:ss`, the form native hosts take. */
export function fullTime(time: CivilTime): string {
  return time.length === 5 ? `${time}:00` : time;
}

/** Normalizes a native `HH:mm:ss` to the family's form: seconds kept only when the picker shows them. */
export function normalizeTime(time: string, seconds: boolean): CivilTime | null {
  if (!isCivilTime(time)) return null;
  return timeFromSeconds(secondsOf(time), seconds);
}

/**
 * Rounds the minutes to the nearest multiple of the interval: 23:58 on 5 → 00:00. Without
 * seconds, seconds round into the minute and drop; with seconds, they are kept as they are.
 */
export function snapToInterval(time: CivilTime, interval: number, seconds = false): CivilTime {
  const total = secondsOf(time);
  const step = Math.max(1, Math.trunc(interval));
  if (seconds) {
    const minutes = Math.floor(total / 60);
    return timeFromSeconds(Math.round(minutes / step) * step * 60 + (total % 60), true);
  }
  return timeFromSeconds(Math.round(total / 60 / step) * step * 60);
}

export function timeInBounds(time: CivilTime, { minimum, maximum }: TimeBounds) {
  const value = secondsOf(time);
  return (!minimum || value >= secondsOf(minimum)) && (!maximum || value <= secondsOf(maximum));
}

export function clampTime(time: CivilTime, bounds: TimeBounds, seconds = false): CivilTime {
  const { minimum, maximum } = bounds;
  if (minimum && maximum && secondsOf(minimum) > secondsOf(maximum)) {
    throw new RangeError("Time Picker minimum must be on or before its maximum.");
  }
  if (minimum && secondsOf(time) < secondsOf(minimum)) return timeFromSeconds(secondsOf(minimum), seconds);
  if (maximum && secondsOf(time) > secondsOf(maximum)) return timeFromSeconds(secondsOf(maximum), seconds);
  return timeFromSeconds(secondsOf(time), seconds);
}

/** First and last selectable seconds since midnight, or null when the bounds exclude every choice. */
export function timeWindow(interval: MinuteInterval, { minimum, maximum }: TimeBounds, seconds: boolean) {
  const step = interval * 60;
  const slotEnd = seconds ? 59 : 0;
  const lower = minimum ? secondsOf(minimum) : 0;
  const upper = maximum ? secondsOf(maximum) : 86_399;
  const firstSlot = Math.floor(lower / step) * step;
  const lastSlot = Math.floor(upper / step) * step;
  const first = lower <= firstSlot + slotEnd ? lower : firstSlot + step;
  const last = Math.min(upper, lastSlot + slotEnd);
  return first <= last ? { first, last } : null;
}

/** Project a time onto both the minute interval and the inclusive bounds. */
export function nearestTime(time: CivilTime, interval: MinuteInterval, bounds: TimeBounds, seconds: boolean): CivilTime | null {
  if (!bounds.minimum && !bounds.maximum) return snapToInterval(time, interval, seconds);
  const window = timeWindow(interval, bounds, seconds);
  if (window === null) return null;
  const value = secondsOf(time);
  if (value <= window.first) return timeFromSeconds(window.first, seconds);
  if (value >= window.last) return timeFromSeconds(window.last, seconds);
  const step = interval * 60;
  const slot = Math.floor(value / step) * step;
  const previous = slot + (seconds ? 59 : 0);
  if (value <= previous) return timeFromSeconds(value, seconds);
  const next = slot + step;
  return timeFromSeconds(value - previous < next - value ? previous : next, seconds);
}

/** The time a fresh picker shows: now, on the interval, inside the bounds. */
export function initialTime(now: Date, interval: MinuteInterval, bounds: TimeBounds, seconds = false): CivilTime | null {
  const time = timeFromSeconds(now.getHours() * 3600 + now.getMinutes() * 60 + (seconds ? now.getSeconds() : 0), seconds);
  return nearestTime(time, interval, bounds, seconds);
}

/** Regions that use a 12-hour clock by default (CLDR), used when Intl cannot tell. */
const twelveHourRegions = new Set(["US", "CA", "AU", "NZ", "IN", "PH", "PK", "EG", "SA", "MX", "CO", "KR", "TW", "MY", "BD", "IE"]);

/** The locale's clock: `Intl` resolved options, then a formatted 13:00, then a region table. */
export function hourCycleFor(locale: string): HourCycle {
  try {
    if (typeof Intl !== "undefined") {
      const format = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" });
      const resolved = format.resolvedOptions() as { hourCycle?: string; hour12?: boolean };
      if (resolved.hourCycle === "h11" || resolved.hourCycle === "h12") return "h12";
      if (resolved.hourCycle === "h23" || resolved.hourCycle === "h24") return "h23";
      if (typeof resolved.hour12 === "boolean") return resolved.hour12 ? "h12" : "h23";
      const text = format.format(new Date(Date.UTC(2026, 0, 1, 13)));
      if (/13/.test(text)) return "h23";
      if (/\b1\b|^1\D/.test(text)) return "h12";
    }
  } catch {
    // Fall through to the region table.
  }
  const region = locale.split(/[-_]/).slice(1).find((tag) => /^[A-Za-z]{2}$/.test(tag))?.toUpperCase()
    ?? (locale.toLowerCase().startsWith("en") ? "US" : "");
  return twelveHourRegions.has(region) ? "h12" : "h23";
}

/**
 * "2:30 PM" or "14:30", through `Intl.DateTimeFormat#format` on a UTC instant. Without Intl the
 * time is built from digits and the day period names passed in.
 */
export function formatTime(
  time: CivilTime,
  locale: string,
  hourCycle: HourCycle,
  seconds: boolean,
  dayPeriods: readonly [string, string] = ["AM", "PM"],
): string {
  const total = secondsOf(time);
  const hour = Math.floor(total / 3600);
  const minute = Math.floor((total % 3600) / 60);
  const second = total % 60;
  try {
    if (typeof Intl !== "undefined") {
      const instant = new Date(Date.UTC(2026, 0, 1, hour, minute, second));
      const text = new Intl.DateTimeFormat(locale, {
        hour: "numeric",
        minute: "2-digit",
        ...(seconds ? { second: "2-digit" as const } : {}),
        hourCycle,
        timeZone: "UTC",
      }).format(instant);
      if (typeof text === "string" && /\d/.test(text)) return text.replace(/ /g, " ");
    }
  } catch {
    // Fall through to the digits.
  }
  const tail = `${pad(minute)}${seconds ? `:${pad(second)}` : ""}`;
  if (hourCycle === "h23") return `${pad(hour)}:${tail}`;
  return `${hour % 12 === 0 ? 12 : hour % 12}:${tail} ${dayPeriods[hour < 12 ? 0 : 1]}`;
}
