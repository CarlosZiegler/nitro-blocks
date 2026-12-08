import { definePrimitive, type ChangeStatus } from "../../core";
import {
  createLiveBuffer,
  curvePath,
  formatChartNumber,
  liveCapacity,
  liveMomentum,
  livePositions,
  pushLive,
  unitY,
  type Domain,
  type LiveBuffer,
} from "../../charts";

/** `momentum` colors the line by the direction of the last change. */
export type LiveLineVariant = "line" | "area";
export type LiveLineSize = "sm" | "md" | "lg";
export type LiveLineTone = "accent" | "momentum";

export type LiveLineState = {
  readonly latest: number | null;
  /** The trend the momentum cues show: -1 falling, 0 flat, 1 rising. */
  readonly momentum: -1 | 0 | 1;
  readonly count: number;
  /** Whether `LiveLine.Value` takes the momentum color. */
  readonly valueTinted: boolean;
};

export interface LiveLineActions {
  getState(): LiveLineState;
  /** Switches the time window, as the window buttons do. */
  setWindow(seconds: number): ChangeStatus;
}

export const liveLinePrimitive = definePrimitive<LiveLineState, LiveLineActions>()({
  parts: ["root", "plot", "value", "grid", "badge", "reference", "windows"],
});

/**
 * The window a live line shows, in seconds: `seconds` when it is a positive number, otherwise the
 * kept samples at `interval` apart.
 */
export function liveWindowFor(seconds: number | undefined, capacity: number, interval: number): number {
  if (seconds !== undefined && Number.isFinite(seconds) && seconds > 0) return seconds;
  return Math.max(capacity - 1, 1) * (Number.isFinite(interval) && interval > 0 ? interval : 1);
}

/** Chart-clock seconds as local `HH:MM:SS`, the scrub label's default time. */
export function formatLiveTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "";
  const date = new Date(seconds * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Ranges VoiceOver and TalkBack step through on a live line, oldest first. */
export const LIVE_ACCESSIBILITY_BINS = 24;

/**
 * Spoken labels of a live window's ranges from `NativeChartView.sampleSummary` (min, max, mean and
 * peak index per range): each range reads its lowest and highest value with the line's formatter.
 */
export function liveRangeLabels(summary: readonly number[], format: (value: number) => string): string[] {
  const labels: string[] = [];
  for (let at = 0; at + 3 < summary.length; at += 4) {
    const min = summary[at]!;
    const max = summary[at + 1]!;
    if (!Number.isFinite(min) || !Number.isFinite(max)) labels.push("");
    else labels.push(min === max ? format(min) : `${format(min)} – ${format(max)}`);
  }
  return labels;
}

export function liveLineHeight(size: LiveLineSize): number {
  if (size === "sm") return 64;
  if (size === "lg") return 200;
  return 120;
}

/**
 * A live buffer for `LiveLine`: `capacity` visible slots plus one more off the left edge, so the
 * oldest point slides out instead of vanishing.
 */
export function createLiveLineBuffer(capacity: number, initial: readonly number[] = []): LiveBuffer {
  return createLiveBuffer(liveCapacity(capacity) + 1, initial);
}

export { pushLive };

/** Path data and the dot position for the visible window. Pure, so it is tested directly. */
export function buildLiveModel(buffer: LiveBuffer, domain: Domain) {
  const visible = buffer.capacity - 1;
  const positions = livePositions(buffer.values.length, visible);
  const points = buffer.values.map((value, index) => ({ x: positions[index]!, y: unitY(value, domain) }));
  const latest = buffer.values.at(-1) ?? null;
  return {
    paths: curvePath(points),
    pointX: positions,
    pointY: points.map((point) => point.y),
    latest,
    momentum: liveMomentum(buffer.values),
    text: latest === null ? "" : formatChartNumber(latest),
  };
}
