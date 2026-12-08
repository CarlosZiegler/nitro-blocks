import { Android, iOS, type HybridObject } from "nitro-core";
import type { NativeChartView } from "./NativeChartView.nitro";

export * from "#nitro/ChartBenchmark";

/**
 * Measures the chart host where the work happens: display frames, a synthetic scrub that moves the
 * selection once per frame through the same path a finger takes, the time a chart takes to draw
 * new data and the app's memory. The example app's benchmark page uses it in Release builds.
 * Results are JSON strings, so the page can show and log them as they are.
 */
@iOS({ language: "swift", implementation: { className: "HybridChartBenchmark" } })
@Android({ language: "kotlin", implementation: { className: "HybridChartBenchmark" } })
export declare class ChartBenchmark extends HybridObject {
  public constructor();
  /** Starts recording display frames until `stopFrames`. */
  startFrames(): void;
  /**
   * Frame statistics since `startFrames`: `frames`, `refreshRate`, frame time `p50`, `p95`, `p99`
   * and `max` in milliseconds, and `dropped`, the frames that missed the display's deadline.
   */
  stopFrames(): string;
  /**
   * Starts a scrub over `target`: one move per display frame for `seconds`, sweeping edge to edge
   * once a second, then a lift. Returns false when the chart cannot scrub.
   */
  startScrub(target: NativeChartView, seconds: number): boolean;
  /** The finished scrub's statistics, including `work` (ms of main-thread time per move), or "". */
  scrubResult(): string;
  /**
   * Starts the tip probe on a live line. For `seconds` it records the distance from each visible
   * path end to its dot, and from each dot to its pulse ring. Returns false when the chart is not live.
   */
  startTipProbe(target: NativeChartView, seconds: number): boolean;
  /**
   * The finished probe as JSON, or "" while still running. Includes `frames`, `refreshRate`,
   * `withHead`, `maxSeries`, `pulseFrames`, and `maxDistance`, `p99Distance` and `maxPulseDistance`
   * in physical pixels.
   */
  tipProbeResult(): string;
  /** Remembers now as the start of a draw measurement. */
  markStart(): void;
  /** Milliseconds from `markStart` to the end of the chart's latest draw, or -1 before one. */
  drawMs(target: NativeChartView): number;
  /** The app's resident memory in megabytes. */
  memoryMB(): number;
  /** Writes one line to the system log with the `ChartBench` tag. */
  log(message: string): void;
}
