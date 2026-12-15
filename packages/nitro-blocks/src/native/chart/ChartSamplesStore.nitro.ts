import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/ChartSamplesStore";

/**
 * The samples of a large or live chart, in the shared C++ core. JavaScript appends or replaces a
 * series with a `Float64Array`'s buffer, read in place; the chart view draws the same session
 * through `samplesHandle`. Implemented in C++ on both platforms, so no sample is copied through
 * Swift or Kotlin.
 */
@iOS({
  language: "c++",
  implementation: { className: "HybridChartSamplesStore", include: "<KitChartStore/HybridChartSamplesStore.hpp>" },
})
@Android({
  language: "c++",
  implementation: { className: "HybridChartSamplesStore", include: "<KitChartStore/HybridChartSamplesStore.hpp>" },
})
export declare class ChartSamplesStore extends HybridObject {
  public constructor();
  /** The core session's id, for `NativeChartView.samplesHandle`. */
  readonly handle: number;
  /**
   * Calls into any chart session, since launch, from a thread other than the one that created it.
   * Sessions are not synchronized: the store and the views must share the JavaScript thread, which
   * NitroUI runs on the main thread. Tests and benchmarks check this stays 0.
   */
  readonly crossThreadCalls: number;
  /**
   * Samples kept per series, the newest first to stay; 0 keeps all. A live stream sets it at once,
   * so a store fed before (or without) a view stays bounded.
   */
  setCapacity(capacity: number): void;
  /** Replaces a series with the doubles in `samples`, at indexes 0, 1, 2, … */
  replace(series: number, samples: ArrayBuffer): void;
  /** Appends the doubles in `samples` after the newest; with a capacity the oldest fall out. */
  append(series: number, samples: ArrayBuffer): void;
  /**
   * Appends samples with their own times: `times` and `samples` hold as many doubles, times in
   * seconds since the Unix epoch (`Date.now() / 1000`), oldest first.
   */
  appendAt(series: number, times: ArrayBuffer, samples: ArrayBuffer): void;
  /** Series the store holds, 1…64. */
  setSeriesCount(count: number): void;
  /** Seconds between the samples of a `replace`: they end now, one spacing apart. Default 1. */
  setSpacing(seconds: number): void;
}
