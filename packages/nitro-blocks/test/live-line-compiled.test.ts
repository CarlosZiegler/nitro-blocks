import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  LiveLine: typeof import("../src/components/live-line").LiveLine;
  createLiveStream: typeof import("../src/components/live-line").createLiveStream;
  liveLinePrimitive: typeof import("../src/components/live-line").liveLinePrimitive;
}>(`
  export { ThemeProvider } from "../src/theme";
  export { LiveLine, createLiveStream, liveLinePrimitive } from "../src/components/live-line";
`);

const { ThemeProvider, LiveLine, createLiveStream, liveLinePrimitive } = components;
type Props = Parameters<typeof LiveLine.Root>[0];

const values = Array.from({ length: 40 }, (_, index) => 100 + Math.sin(index));

function mount(props: Partial<Props>, reducedMotion = false) {
  const stream = props.stream ?? createLiveStream({ capacity: 40, initial: values, interval: 0.25 });
  flush(() =>
    render(
      createElement(ThemeProvider, { scheme: "light", reducedMotion }, createElement(LiveLine.Root, { label: "Price", stream, interval: 0.25, ...props } as Props)),
    ),
  );
  const host = nativeProps("KitChartView", props.label ?? "Price");
  if (!host) throw new Error("No chart host");
  return host;
}

afterEach(() => render(null));

describe("LiveLine host props", () => {
  test("a single line gets a time window, a badge and a value guide by default", () => {
    const host = mount({});
    // 40 kept values a quarter second apart: 39 intervals.
    expect(host.liveWindow).toBe(9.75);
    expect(host.sampleInterval).toBe(0.25);
    expect(host.badge).toBe("accent");
    expect(host.valueGuide).toBe(true);
    expect(host.liveMomentum).toBe("off");
    expect(host.momentumArrows).toBe(false);
    expect(host.placeholder).toBe("empty"); // The host shows the fallback only without a visible head.
    expect(host.interaction).toBe("scrub");
    expect(host.liveSmoothing).toBe(0.08);
    expect(host.endDot).toBe(true);
    expect(host.badgeText).toBe(String(Math.round(values.at(-1)! * 100) / 100));
  });

  test("a small line has no badge; a minimal badge and a reference pass through", () => {
    expect(mount({ size: "sm" }).badge).toBe("none");
    const host = mount({ badge: { variant: "minimal", tail: false }, reference: { value: 101, label: "Open" }, valueGuide: false });
    expect(host.badge).toBe("minimal");
    expect(host.badgeTail).toBe(false);
    expect(host.valueGuide).toBe(false);
    expect(host.referenceValue).toBe(101);
    expect(host.referenceLabel).toBe("Open");
  });

  test("momentum detects or forces a direction; the tone colors the line as well", () => {
    let host = mount({ momentum: true });
    expect(host.liveMomentum).toBe("detect");
    expect(host.momentumArrows).toBe(true);
    expect(host.momentumColor).toEqual(["badge"]);
    host = mount({ momentum: "down" });
    expect(host.liveMomentum).toBe("down");
    host = mount({ tone: "momentum" });
    expect(host.liveMomentum).toBe("detect");
    expect(host.momentumArrows).toBe(false);
    expect(host.momentumColor).toEqual(["badge", "line"]);
  });

  test("several series draw one dot each, without the badge, arrows or fill", () => {
    const stream = createLiveStream({ capacity: 40, series: 3 });
    const host = mount({ stream, momentum: true, series: [{ label: "Yes" }, { label: "No" }, { label: "Maybe" }], hiddenSeries: [1] });
    expect(host.seriesCount).toBe(3);
    expect(host.seriesNames).toEqual(["Yes", "No", "Maybe"]);
    expect(host.badge).toBe("none");
    expect(host.valueGuide).toBe(false);
    expect(host.momentumArrows).toBe(false);
    expect(host.areaFill).toBe(0);
    expect(host.seriesHidden).toEqual([0, 1, 0]);
    expect((host.seriesColors as unknown[]).length).toBe(3);
  });

  test("loading, empty and paused reach the host", () => {
    expect(mount({ loading: true }).placeholder).toBe("loading");
    const empty = mount({ stream: createLiveStream({ capacity: 10 }), emptyText: "No data" });
    expect(empty.placeholder).toBe("empty");
    expect(empty.emptyText).toBe("No data");
    expect(mount({ paused: true, exaggerate: true }).livePaused).toBe(true);
  });

  test("windows switch uncontrolled, ask the owner first, and refuse when prevented", () => {
    const changes: number[] = [];
    const api = liveLinePrimitive.createApi();
    let refuse = false;
    mount({
      api,
      windows: [
        { label: "10 s", seconds: 10 },
        { label: "1 min", seconds: 60 },
      ],
      defaultWindow: 10,
      onWindowChange: (seconds, details) => {
        changes.push(seconds);
        if (refuse) details.preventDefault();
      },
    });
    expect(nativeProps("KitChartView", "Price")?.liveWindow).toBe(10);
    expect(flush(() => api.current!.setWindow(60))).toBe("accepted");
    expect(nativeProps("KitChartView", "Price")?.liveWindow).toBe(60);
    refuse = true;
    expect(flush(() => api.current!.setWindow(10))).toBe("refused");
    expect(nativeProps("KitChartView", "Price")?.liveWindow).toBe(60);
    expect(changes).toEqual([60, 10]);
  });

  test("a scrub formats its label in JavaScript and clears it on release", () => {
    const points: ({ time: number; value: number } | null)[] = [];
    const hostRef = { current: null as { scrubLabel?: string } | null };
    const host = mount({
      hostRef: hostRef as unknown as Props["hostRef"],
      formatValue: (value) => `$${value.toFixed(1)}`,
      formatTime: (seconds) => `t${seconds}`,
      onScrub: (point) => points.push(point),
    });
    const onScrub = host.onScrub as (time: number, value: number, phase: string) => void;
    const view = hostRef.current!;
    onScrub(1000, 12.34, "begin");
    expect(view.scrubLabel).toBe("$12.3 · t1000");
    onScrub(Number.NaN, Number.NaN, "end");
    expect(view.scrubLabel).toBe("");
    expect(points).toEqual([{ time: 1000, value: 12.34 }, null]);
  });
});
