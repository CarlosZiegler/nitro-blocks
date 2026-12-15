import { useState, useSyncExternalStore } from "react";
import { liveCapacity, liveTrend } from "../../charts";
import { ChartSamplesStore } from "../../native/chart/ChartSamplesStore.nitro";
import type { NativeChartView } from "../../native/chart/NativeChartView.nitro";

/** What a stream's readers see: the first series' newest value and the direction it is moving. */
export type LiveStreamSnapshot = {
  readonly latest: number | null;
  /** -1 falling, 1 rising, 0 flat: the change over the last 5 of 20 values, as the chart detects it. */
  readonly momentum: -1 | 0 | 1;
  /** Values pushed so far. */
  readonly count: number;
};

/**
 * Live series whose samples go straight to the native chart: `push` appends to the host's ring
 * buffer without a React render, and the host scrolls the line by the clock. Each sample has a
 * time: `push` stamps it on arrival, `pushAt` takes the producer's. Readers that show the newest
 * value (`LiveLine.Value`, a tone) hear about it at most every `readoutInterval` ms.
 */
export type LiveStream = {
  /** Samples the chart keeps per series. */
  readonly capacity: number;
  /** Series in the stream; `push` feeds the first. */
  readonly series: number;
  /** Appends values to the first series, stamped now; a batch spreads over the time since the last. */
  push(...values: number[]): void;
  /** Appends many values at once, such as a backlog after reconnecting. */
  pushMany(values: ArrayLike<number>): void;
  /** Appends values to one series, stamped now. */
  pushTo(series: number, ...values: number[]): void;
  /** Appends one value at its own time, in seconds since the Unix epoch (`Date.now() / 1000`). */
  pushAt(time: number, value: number, series?: number): void;
  /** Appends values at their own times (seconds, oldest first); `times` and `values` pair up. */
  pushManyAt(times: ArrayLike<number>, values: ArrayLike<number>, series?: number): void;
  /** Replaces the first series with these values, ending now, `interval` seconds apart. */
  reset(values?: ArrayLike<number>): void;
  snapshot(): LiveStreamSnapshot;
  /** Calls `listener` after pushes, throttled. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** The native store's handle, for the chart host's `samplesHandle`. */
  readonly handle: number;
  /** Connects the native host; the chart family calls it. */
  attach(host: NativeChartView | null): void;
};

export type LiveStreamOptions = {
  /** Samples kept per series. Up to `MAX_LIVE_CAPACITY`. */
  capacity: number;
  initial?: ArrayLike<number>;
  /** Series in the stream, 1…8. Default 1. */
  series?: number;
  /** Seconds between `initial` and `reset` values, which end now. Default 1. */
  interval?: number;
  /** Milliseconds between readout updates. Default 100. */
  readoutInterval?: number;
};

/**
 * The finite values among `values[from…to)` as a `Float64Array` with its own buffer, which is what
 * the native store reads. Two passes, no intermediate arrays, so a large backlog is copied once.
 */
function finiteSamples(values: ArrayLike<number>, from = 0, to = values.length): Float64Array {
  let count = 0;
  for (let index = from; index < to; index++) if (Number.isFinite(values[index]!)) count++;
  const out = new Float64Array(count);
  let at = 0;
  for (let index = from; index < to; index++) {
    const value = values[index]!;
    if (Number.isFinite(value)) out[at++] = value;
  }
  return out;
}

/** Samples a backlog is sent in, so one push never needs one huge temporary buffer. */
const BATCH = 65_536;

/** The samples a stream keeps natively: the window plus the two sliding out at the left edge. */
export function liveStreamCapacity(capacity: number): number {
  return liveCapacity(capacity) + 2;
}

/** Creates a live stream outside React; `useLiveStream` keeps one per component. */
export function createLiveStream({
  capacity,
  initial = [],
  series = 1,
  interval = 1,
  readoutInterval = 100,
}: LiveStreamOptions): LiveStream {
  const size = liveCapacity(capacity);
  const seriesCount = Math.min(8, Math.max(1, Math.floor(Number.isFinite(series) ? series : 1)));
  // The samples live in the native store, bounded from the start: a stream fed before a view
  // mounts, or without one, never grows past its window. JavaScript keeps the first series' last
  // 20 values for the readout.
  const store = new ChartSamplesStore();
  store.setCapacity(liveStreamCapacity(size));
  store.setSeriesCount(seriesCount);
  store.setSpacing(interval > 0 && Number.isFinite(interval) ? interval : 1);
  const seed = finiteSamples(initial);
  store.replace(0, seed.subarray(Math.max(0, seed.length - size)).slice().buffer as ArrayBuffer);
  let recent: number[] = Array.from(seed.subarray(Math.max(0, seed.length - 20)));
  let count = seed.length;
  // Every append and reset moves the revision, so the snapshot is never stale, even when a reset
  // leaves the count where it was.
  let revision = 0;
  let host: NativeChartView | null = null;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  let snapshotRevision = -1;
  let snapshot: LiveStreamSnapshot = { latest: null, momentum: 0, count: 0 };

  // Current at every read; the same object until the stream changes, so React sees no change.
  const current = () => {
    if (snapshotRevision !== revision) {
      snapshot = { latest: recent.length ? recent[recent.length - 1]! : null, momentum: liveTrend(recent), count };
      snapshotRevision = revision;
    }
    return snapshot;
  };
  const notify = () => {
    timer = undefined;
    last = Date.now();
    for (const listener of listeners) listener();
  };
  const schedule = () => {
    if (timer !== undefined || listeners.size === 0) return;
    const wait = Math.max(0, readoutInterval - (Date.now() - last));
    timer = setTimeout(notify, wait);
  };

  const remember = (batch: Float64Array) => {
    for (let index = Math.max(0, batch.length - 20); index < batch.length; index++) recent.push(batch[index]!);
    if (recent.length > 20) recent = recent.slice(-20);
  };
  const changed = (series: number, sent: number) => {
    if (!sent) return;
    if (series === 0) {
      count += sent;
      revision++;
    }
    host?.samplesChanged(series, sent);
    schedule();
  };
  const seriesIndex = (value: number | undefined) => {
    const index = Math.floor(value ?? 0);
    return index >= 0 && index < seriesCount ? index : -1;
  };
  const append = (values: ArrayLike<number>, series = 0) => {
    const index = seriesIndex(series);
    if (index < 0) return;
    let sent = 0;
    for (let from = 0; from < values.length; from += BATCH) {
      const batch = finiteSamples(values, from, Math.min(values.length, from + BATCH));
      if (!batch.length) continue;
      if (index === 0) remember(batch);
      store.append(index, batch.buffer as ArrayBuffer);
      sent += batch.length;
    }
    changed(index, sent);
  };
  const appendAt = (times: ArrayLike<number>, values: ArrayLike<number>, series = 0) => {
    const index = seriesIndex(series);
    if (index < 0) return;
    const length = Math.min(times.length, values.length);
    let sent = 0;
    for (let from = 0; from < length; from += BATCH) {
      const to = Math.min(length, from + BATCH);
      // Pairs whose time and value are both finite.
      let kept = 0;
      for (let at = from; at < to; at++) if (Number.isFinite(times[at]!) && Number.isFinite(values[at]!)) kept++;
      if (!kept) continue;
      const stamps = new Float64Array(kept);
      const batch = new Float64Array(kept);
      let at = 0;
      for (let source = from; source < to; source++) {
        if (!Number.isFinite(times[source]!) || !Number.isFinite(values[source]!)) continue;
        stamps[at] = times[source]!;
        batch[at++] = values[source]!;
      }
      if (index === 0) remember(batch);
      store.appendAt(index, stamps.buffer as ArrayBuffer, batch.buffer as ArrayBuffer);
      sent += kept;
    }
    changed(index, sent);
  };

  return {
    capacity: size,
    series: seriesCount,
    push: (...values) => append(values),
    pushMany: (values) => append(values),
    pushTo: (series, ...values) => append(values, series),
    pushAt: (time, value, series) => appendAt([time], [value], series),
    pushManyAt: (times, values, series) => appendAt(times, values, series),
    reset: (values = []) => {
      const kept = finiteSamples(values);
      const window = kept.subarray(Math.max(0, kept.length - size)).slice();
      count = window.length;
      recent = Array.from(window.subarray(Math.max(0, window.length - 20)));
      revision++;
      store.replace(0, window.buffer as ArrayBuffer);
      host?.samplesChanged(0, -1);
      schedule();
    },
    snapshot: current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
      };
    },
    handle: store.handle,
    attach: (next) => {
      host = next;
      next?.samplesChanged(0, -1);
    },
  };
}

/** A live stream that lives as long as the component. Options apply when it is created. */
export function useLiveStream(
  capacity: number,
  initial?: ArrayLike<number>,
  options?: Omit<LiveStreamOptions, "capacity" | "initial">,
): LiveStream {
  const [stream] = useState(() => createLiveStream({ ...options, capacity, initial }));
  return stream;
}

const idleReadout = { subscribe: () => () => {}, snapshot: () => undefined };

/** The stream's snapshot, re-rendering at the stream's readout pace. */
export function useLiveSnapshot(stream: LiveStream | undefined): LiveStreamSnapshot | undefined {
  const readout = stream ?? idleReadout;
  return useSyncExternalStore(readout.subscribe, readout.snapshot, readout.snapshot);
}
