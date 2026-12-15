import { mock } from "bun:test";
import { dirname, join } from "node:path";

// Use the renderer's color parser without initializing its native runtime in Bun.
const renderer = dirname(require.resolve("nitro-ui-renderer/package.json"));
const { normalizeColor } = await import(join(renderer, "src", "normalizeColor.ts"));
mock.module("nitro-ui-renderer", () => ({
  processColor(color: unknown) {
    const value = normalizeColor(color);
    if (value === null) throw new Error(`Invalid color "${color}".`);
    return value;
  },
}));
mock.module("nitro-ui-core", () => ({ Platform: { OS: "ios" } }));

// Unit tests run in Bun without the native runtime. Native hosts are exercised by the iOS harness.
mock.module("nitro-ui-glass", () => ({
  isLiquidGlassSupported: false,
  LiquidGlassView: () => null,
  LiquidGlassContainerView: () => null,
}));

mock.module("../src/native/semantics/AccessibilityService.nitro", () => ({
  AccessibilityService: class {
    isReduceTransparencyEnabled() {
      return false;
    }

    observeReduceTransparency() {
      return () => {};
    }

    isReduceMotionEnabled() {
      return false;
    }

    observeReduceMotion() {
      return () => {};
    }
  },
}));

// The C++ samples store: a stand-in that records what a chart sends.
mock.module("../src/native/chart/ChartSamplesStore.nitro", () => ({
  ChartSamplesStore: class {
    handle = 1;
    crossThreadCalls = 0;
    capacity = 0;
    series: number[][] = [];
    setCapacity(capacity: number) {
      this.capacity = capacity;
    }
    replace(series: number, samples: ArrayBuffer) {
      this.series[series] = [...new Float64Array(samples)];
    }
    append(series: number, samples: ArrayBuffer) {
      this.series[series] = [...(this.series[series] ?? []), ...new Float64Array(samples)];
    }
    times: number[][] = [];
    seriesCount = 1;
    spacing = 1;
    appendAt(series: number, times: ArrayBuffer, samples: ArrayBuffer) {
      this.append(series, samples);
      this.times[series] = [...(this.times[series] ?? []), ...new Float64Array(times)];
    }
    setSeriesCount(count: number) {
      this.seriesCount = count;
    }
    setSpacing(seconds: number) {
      this.spacing = seconds;
    }
  },
}));

mock.module("../src/native/text/TextScale.nitro", () => ({
  TextScale: class {
    factor() {
      return 1;
    }

    observe() {
      return () => {};
    }
  },
}));
