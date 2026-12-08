/** The native side of large line charts: a `ChartSamplesStore` per chart, filled when values change. */
import { useLayoutEffect, useRef, type Ref, type RefObject } from "react";
import { ChartSamplesStore } from "../../native/chart/ChartSamplesStore.nitro";
import type { NativeChartView } from "../../native/chart/NativeChartView.nitro";
import { toSamples, type SeriesValues } from "./samples";

/**
 * Sends each series to a native store whenever its values change, and tells the host. Returns the
 * ref to put on the host and the store's handle for its `samplesHandle`.
 */
export function useSampleUpload(
  enabled: boolean,
  series: readonly { values: SeriesValues }[],
  count: number,
  forwarded?: Ref<NativeChartView>,
): { bind: (view: NativeChartView | null) => void; handle: number } {
  // Created the first time the chart draws from samples, then kept for its lifetime.
  const lazy = useRef<ChartSamplesStore | undefined>(undefined);
  if (enabled && !lazy.current) lazy.current = new ChartSamplesStore();
  const host: RefObject<NativeChartView | null> = useRef(null);
  const forwardedRef = useRef(forwarded);
  forwardedRef.current = forwarded;
  const sent = useRef<{ values: SeriesValues; count: number }[]>([]);
  const bind = useRef((view: NativeChartView | null) => {
    host.current = view;
    sent.current = [];
    const target = forwardedRef.current;
    if (typeof target === "function") target(view);
    else if (target) (target as RefObject<NativeChartView | null>).current = view;
  }).current;
  useLayoutEffect(() => {
    const view = host.current;
    const target = lazy.current;
    if (!enabled || !view || !target) {
      sent.current = [];
      return;
    }
    series.forEach((entry, index) => {
      const previous = sent.current[index];
      if (previous && previous.values === entry.values && previous.count === count) return;
      target.replace(index, toSamples(entry.values, count));
      view.samplesChanged(index, -1);
      sent.current[index] = { values: entry.values, count };
    });
    sent.current.length = series.length;
  });
  return { bind, handle: lazy.current?.handle ?? 0 };
}
