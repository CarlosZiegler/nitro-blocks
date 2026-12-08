import { describe, expect, test } from "bun:test";
import { ChartSamplesStore } from "../src/native/chart/ChartSamplesStore.nitro";
import { createLiveStream } from "../src/components/live-line/stream";

type StoreMock = { series: number[][]; times: number[][]; seriesCount: number; spacing: number };

// The stream creates its store first; the mock records the newest one.
const stores: StoreMock[] = [];
const original = ChartSamplesStore.prototype.setCapacity;
ChartSamplesStore.prototype.setCapacity = function (this: StoreMock, capacity: number) {
  stores.push(this);
  return original.call(this, capacity);
};
const getStore = () => stores[stores.length - 1]!;

describe("live streams", () => {
  test("bound the native store at creation and keep the snapshot current", () => {
    const stream = createLiveStream({ capacity: 50, initial: [1, 2, 3, 4, 5, 6] });
    expect(stream.capacity).toBe(50);
    expect(stream.series).toBe(1);
    // A steady climb is rising; fewer than five values say nothing.
    expect(stream.snapshot()).toEqual({ latest: 6, momentum: 1, count: 6 });
    stream.push(0);
    expect(stream.snapshot()).toEqual({ latest: 0, momentum: -1, count: 7 });
    // A reset that leaves the count where it was still shows the new values.
    stream.reset([7, 8, 8, 8, 8, 8, 8]);
    expect(stream.snapshot()).toEqual({ latest: 8, momentum: 0, count: 7 });
    stream.push(Number.NaN, Number.POSITIVE_INFINITY);
    expect(stream.snapshot().count).toBe(7);
    expect(createLiveStream({ capacity: 10, initial: [1, 2, 3] }).snapshot().momentum).toBe(0);
  });

  test("send a large backlog in batches without losing the count or the last values", () => {
    const stream = createLiveStream({ capacity: 100 });
    const backlog = new Float64Array(200_000).map((_, index) => index);
    stream.pushMany(backlog);
    expect(stream.snapshot()).toEqual({ latest: 199_999, momentum: 1, count: 200_000 });
    stream.pushMany([5]);
    expect(stream.snapshot().latest).toBe(5);
    expect(stream.snapshot().count).toBe(200_001);
  });

  test("keep the snapshot object until something changes", () => {
    const stream = createLiveStream({ capacity: 10, initial: [1] });
    const first = stream.snapshot();
    expect(stream.snapshot()).toBe(first);
    stream.push(1);
    expect(stream.snapshot()).not.toBe(first);
    expect(stream.snapshot().momentum).toBe(0);
  });

  test("push values at their own times, dropping pairs that are not finite", () => {
    const stream = createLiveStream({ capacity: 10, interval: 0.5 });
    const store = getStore();
    stream.pushAt(1_000, 4);
    stream.pushManyAt([1_001, Number.NaN, 1_002], [5, 6, Number.POSITIVE_INFINITY]);
    expect(stream.snapshot()).toEqual({ latest: 5, momentum: 0, count: 2 });
    expect(store.times[0]).toEqual([1_000, 1_001]);
    expect(store.spacing).toBe(0.5);
  });

  test("feed several series from one stream; the readout follows the first", () => {
    const stream = createLiveStream({ capacity: 10, series: 3 });
    const store = getStore();
    expect(stream.series).toBe(3);
    expect(store.seriesCount).toBe(3);
    stream.pushTo(2, 9, 8);
    stream.pushAt(2_000, 7, 1);
    stream.pushTo(5, 1);
    expect(store.series[2]).toEqual([9, 8]);
    expect(store.series[1]).toEqual([7]);
    expect(stream.snapshot().count).toBe(0);
    stream.push(3);
    expect(stream.snapshot()).toEqual({ latest: 3, momentum: 0, count: 1 });
  });
});

describe("live range labels", () => {
  test("read each range's lowest and highest value", async () => {
    const { liveRangeLabels } = await import("../src/components/live-line/primitive");
    const labels = liveRangeLabels([1, 3, 2, 7, 4, 4, 4, 9, Number.NaN, Number.NaN, Number.NaN, 0], (value) => `${value} bpm`);
    expect(labels).toEqual(["1 bpm – 3 bpm", "4 bpm", ""]);
  });
});
