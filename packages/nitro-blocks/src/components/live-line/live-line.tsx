// LiveLine follows the design and behaviour of Liveline by Benji Taylor
// (https://github.com/benjitaylor/liveline), MIT licensed. Its notice is in LICENSE.liveline
// next to this file and ships with this component.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useLiveSnapshot, type LiveStream } from "./stream";
import { NumberTicker } from "../../charts/ui/ticker";
import { ChartSamplesStore } from "../../native/chart/ChartSamplesStore.nitro";
import { View, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import { actionDetails, type ActionDetails, type Controller } from "../../core";
import { formatChartNumber, liveTrend, type Domain, type LiveBuffer } from "../../charts";
import { colorOf } from "../../charts/ui/cartesian";
import { ChartHost, type NativeChartProps } from "../../native/chart/chart-view";
import type { NativeChartView } from "../../native/chart/NativeChartView.nitro";
import { Semantics } from "../../native/semantics";
import { SegmentedControl } from "../segmented-control";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import {
  createLiveLineBuffer,
  formatLiveTime,
  LIVE_ACCESSIBILITY_BINS,
  liveLineHeight,
  liveRangeLabels,
  liveLinePrimitive,
  liveWindowFor,
  pushLive,
  type LiveLineActions,
  type LiveLineSize,
  type LiveLineState,
  type LiveLineTone,
  type LiveLineVariant,
} from "./primitive";

export type LiveLinePart = (typeof liveLinePrimitive.parts)[number];
type LiveLineStyles = PartStyles<LiveLinePart, LiveLineVariant, LiveLineSize, LiveLineState>;

/** A time window the `windows` buttons offer: a localized label and the seconds it shows. */
export type LiveLineWindow = { readonly label: string; readonly seconds: number };
/** The point under a scrubbing finger: chart-clock seconds (`Date.now() / 1000`) and the value. */
export type LiveLineScrubPoint = { readonly time: number; readonly value: number };
/** A value pill right of the dot. `minimal` is a quiet outline; `tail` points it at the dot. */
export type LiveLineBadge = boolean | { readonly variant?: "accent" | "minimal"; readonly tail?: boolean };
/** Parts that take the rising or falling color. */
export type LiveLineMomentumPart = "badge" | "value" | "line";
/** One line of a multi-series live chart: a localized name and an optional color. */
export type LiveLineSeries = { readonly label: string; readonly color?: ColorValue };

export type LiveLineProps = Pick<SharedViewProps, "layout"> & {
  /** Accessible name, localized. Required. */
  label: string;
  /**
   * The values to draw, from `useLiveStream`: pushes go to the native chart without a React
   * render. Use it for fast or large streams.
   */
  stream?: LiveStream;
  /** The window to draw, from `useLiveLine` or `createLiveLineBuffer` and `pushLive`; only new values are sent. */
  buffer?: LiveBuffer;
  /**
   * Seconds between values: spaces the values a buffer or a stream starts with, and sets the
   * default `window`. Default 1.
   */
  interval?: number;
  /** Seconds of history on screen, controlled. Switching it eases over 750 ms. */
  window?: number;
  /** The first window when `window` is not controlled. Default: the capacity times `interval`. */
  defaultWindow?: number;
  /** Buttons that switch `window`. Labels come localized from the app. */
  windows?: readonly LiveLineWindow[];
  /** Accessible name of the window buttons, localized. Defaults to `label`. */
  windowsLabel?: string;
  onWindowChange?: (seconds: number, details: ActionDetails) => void;
  /** How fast the dot follows a new value, 0–1 per 60 Hz frame; small moves get faster. Default 0.08. */
  smoothing?: number;
  variant?: LiveLineVariant;
  size?: LiveLineSize;
  height?: number;
  /** `momentum` crossfades the line to the rising or falling color as the trend changes. */
  tone?: LiveLineTone;
  /** Spoken text, localized; defaults to the latest value. */
  summary?: string;
  formatValue?: (value: number) => string;
  /** Formats chart-clock seconds for the scrub label. Default: local `HH:MM:SS`. */
  formatTime?: (seconds: number) => string;
  showGrid?: boolean;
  /** The dot at the end of the line. Default true. */
  dot?: boolean;
  /** A ring that pulses from the dot every 1.5 s. None when motion is reduced. */
  pulse?: boolean;
  /** Arrows that run beside the dot in the trend's direction: `true` detects it, or force one. */
  momentum?: boolean | "up" | "down" | "flat";
  /** Parts that take the rising or falling color. Default `["badge"]`, plus `line` for `tone="momentum"`. */
  momentumColor?: readonly LiveLineMomentumPart[];
  /** A value pill that follows the dot. Default on for `md` and `lg` single-series lines. */
  badge?: LiveLineBadge;
  /** A dashed line across the plot at the current value. Default on with the badge. */
  valueGuide?: boolean;
  /** A labeled horizontal line, such as a target or a previous close. The label is localized. */
  reference?: { readonly value: number; readonly label?: string };
  /** A tight value range that makes small moves visible. */
  exaggerate?: boolean;
  /** A breathing placeholder line until data arrives. */
  loading?: boolean;
  /** Shown, localized, in a gap of a faint line while there is no data. */
  emptyText?: string;
  /** Stops scrolling; values keep arriving and the line catches up on resume. */
  paused?: boolean;
  /** Touch and drag to read a time and value. Default true. */
  scrub?: boolean;
  /** The point under the finger while scrubbing, throttled; null on release. */
  onScrub?: (point: LiveLineScrubPoint | null) => void;
  /** Several lines from one stream (`useLiveStream(capacity, [], { series })`), each named for assistive tech. */
  series?: readonly LiveLineSeries[];
  /** Indexes of series to hide; they fade out and back in. */
  hiddenSeries?: readonly number[];
  /** Fades the oldest edge of the line out. Default true. */
  fadeEdge?: boolean;
  animating?: boolean;
  styles?: LiveLineStyles;
  api?: Controller<LiveLineActions>;
  agentId?: string;
  /** The native host, for benchmarks and tests. */
  hostRef?: Ref<NativeChartView>;
  children?: ReactNode;
};

type LiveInstance = {
  context: StyleContext<LiveLineVariant, LiveLineSize, LiveLineState>;
  style: PartStyleResolver<LiveLinePart>;
  value: string;
  height: number;
  host: Omit<NativeChartProps, "layout">;
  hostRef?: Ref<NativeChartView>;
  /** The value domain the host reports. */
  domain?: Domain;
  windows?: {
    label: string;
    options: readonly LiveLineWindow[];
    value: number;
    change(seconds: number): void;
  };
};

const parts = createParts<LiveLinePart, LiveInstance>("LiveLine");
let revisions = 0;

const tinted = (tokens: StyleContext<LiveLineVariant, LiveLineSize, LiveLineState>["tokens"], momentum: number, fallback: string) =>
  momentum > 0 ? tokens.chart.positive : momentum < 0 ? tokens.chart.negative : fallback;

const defaults: LiveLineStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  plot: ({ tokens }) => ({ style: { borderColor: tokens.chart.series[0] } }),
  grid: ({ tokens }) => ({ style: { borderColor: tokens.chart.grid } }),
  value: ({ tokens, state }) => ({
    text: {
      ...textStyle(tokens, "title2", state.valueTinted ? tinted(tokens, state.momentum, tokens.colors.foreground) : tokens.colors.foreground),
      numberOfLines: 1,
    },
  }),
  badge: ({ tokens }) => ({ style: { borderColor: tokens.chart.series[0] } }),
  reference: ({ tokens }) => ({ style: { borderColor: tokens.chart.axis } }),
  windows: () => ({ layout: { alignSelf: "flex-start" } }),
};

export function useLiveLinePart(props: PartProps<LiveLinePart>, defaultPart: LiveLinePart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

/** A live window: `buffer` to pass to `LiveLine.Root` and `push` to append values. */
export function useLiveLine(capacity: number, initial: readonly number[] = []) {
  const [buffer, setBuffer] = useState(() => createLiveLineBuffer(capacity, initial));
  const push = useCallback((...values: number[]) => setBuffer((current) => pushLive(current, ...values).buffer), []);
  return { buffer, push };
}

function momentumMode(momentum: LiveLineProps["momentum"], tone: LiveLineTone): "off" | "detect" | "up" | "down" | "flat" {
  if (momentum === "up" || momentum === "down" || momentum === "flat") return momentum;
  return momentum || tone === "momentum" ? "detect" : "off";
}

function Root({
  label,
  buffer,
  stream,
  interval = 1,
  window: controlledWindow,
  defaultWindow,
  windows,
  windowsLabel,
  onWindowChange,
  smoothing = 0.08,
  variant = "area",
  size = "md",
  height,
  tone = "accent",
  summary,
  formatValue,
  formatTime,
  showGrid = true,
  dot = true,
  pulse = true,
  momentum,
  momentumColor,
  badge,
  valueGuide,
  reference,
  exaggerate = false,
  loading = false,
  emptyText,
  paused = false,
  scrub = true,
  onScrub,
  series,
  hiddenSeries,
  fadeEdge = true,
  animating = true,
  styles,
  layout,
  api,
  agentId,
  hostRef,
  children,
}: LiveLineProps) {
  const { tokens, reducedMotion } = useTheme();
  const spacing = Number.isFinite(interval) && interval > 0 ? interval : 1;
  // Samples the host keeps: the stream's capacity, or the buffer's window and the one sliding out.
  const capacity = stream ? stream.capacity : Math.max((buffer?.capacity ?? 2) - 1, 1);
  const snapshot = useLiveSnapshot(stream);
  const values = buffer?.values ?? [];
  const latestValue = stream ? (snapshot?.latest ?? null) : (values.at(-1) ?? null);
  const trend = stream ? (snapshot?.momentum ?? 0) : liveTrend(values);
  const count = stream ? Math.min(snapshot?.count ?? 0, capacity) : values.length;
  const seriesCount = stream?.series ?? 1;
  const single = seriesCount === 1;

  // The window: controlled, or kept here.
  const [ownWindow, setOwnWindow] = useState(() => liveWindowFor(defaultWindow, capacity, spacing));
  const shownWindow = liveWindowFor(controlledWindow ?? ownWindow, capacity, spacing);
  const latestProps = useRef({ onWindowChange, controlledWindow });
  latestProps.current = { onWindowChange, controlledWindow };
  const changeWindow = useRef((seconds: number, source: "user" | "agent" | "api") => {
    const details = actionDetails(source);
    latestProps.current.onWindowChange?.(seconds, details);
    if (details.defaultPrevented) return "refused" as const;
    if (latestProps.current.controlledWindow === undefined) setOwnWindow(seconds);
    return "accepted" as const;
  }).current;

  const parts$ = momentumColor ?? (tone === "momentum" ? (["badge", "line", "value"] as const) : (["badge"] as const));
  const mode = momentumMode(momentum, tone);
  const tintedTrend = mode === "up" ? 1 : mode === "down" ? -1 : mode === "flat" || mode === "off" ? 0 : trend;
  const state = {
    latest: latestValue,
    momentum: tintedTrend,
    count,
    valueTinted: parts$.includes("value"),
  } as const;
  const styled = usePartStyles(tokens, variant, size, state, defaults, styles, "liveLine");
  const ink = colorOf(styled.style("plot").style, "borderColor") ?? tokens.chart.series[0];
  const grid = colorOf(styled.style("grid").style, "borderColor") ?? tokens.chart.grid;
  const badgeStyle = styled.style("badge").style;
  const badgeFill = colorOf(badgeStyle, "borderColor") ?? ink;
  const referenceColor = colorOf(styled.style("reference").style, "borderColor") ?? tokens.chart.axis;
  const seriesColors = useMemo(
    () =>
      single
        ? [ink]
        : Array.from({ length: seriesCount }, (_, index) => series?.[index]?.color ?? tokens.chart.series[index % tokens.chart.series.length]!),
    [single, ink, seriesCount, series, tokens.chart.series],
  );
  const colorKey = seriesColors.map(String).join("|");
  const revision = useMemo(() => ++revisions, [colorKey, grid, variant, capacity, seriesCount]);

  // Samples go to the host as deltas: a stream pushes them itself; a buffer sends what is new.
  const host = useRef<NativeChartView | null>(null);
  const sent = useRef<{ total: number; buffer: LiveBuffer } | undefined>(undefined);
  const forwarded = useRef(hostRef);
  forwarded.current = hostRef;
  const bind = useRef((view: NativeChartView | null) => {
    host.current = view;
    sent.current = undefined;
    const target = forwarded.current;
    if (typeof target === "function") target(view);
    else if (target) (target as { current: NativeChartView | null }).current = view;
  }).current;
  useLayoutEffect(() => {
    if (!stream) return;
    stream.attach(host.current);
    return () => stream.attach(null);
  }, [stream]);
  // A buffer gets its own store; only the values it gained since the last render are sent.
  const [bufferStore] = useState(() => {
    if (stream) return undefined;
    const store = new ChartSamplesStore();
    store.setCapacity(capacity + 2);
    store.setSpacing(spacing);
    return store;
  });
  useLayoutEffect(() => {
    const view = host.current;
    if (stream || !buffer || !view || !bufferStore) return;
    const previous = sent.current;
    const added = previous ? buffer.total - previous.total : -1;
    if (previous?.buffer === buffer) return;
    if (previous && added >= 0 && added <= buffer.values.length && previous.buffer.capacity === buffer.capacity) {
      if (added > 0) {
        bufferStore.append(0, Float64Array.from(buffer.values.slice(-added)).buffer as ArrayBuffer);
        view.samplesChanged(0, added);
      }
    } else {
      bufferStore.replace(0, Float64Array.from(buffer.values).buffer as ArrayBuffer);
      view.samplesChanged(0, -1);
    }
    sent.current = { total: buffer.total, buffer };
  });

  // VoiceOver and TalkBack step through 24 ranges of the window, relabeled once a second as values
  // arrive; reading a label never waits for this.
  const [rangeLabels, setRangeLabels] = useState<readonly string[]>([]);
  const format = useRef({ formatValue, formatTime, onScrub });
  format.current = { formatValue, formatTime, onScrub };
  useEffect(() => {
    const refresh = () => {
      const view = host.current;
      if (!view) return;
      const labels = liveRangeLabels(view.sampleSummary(0, LIVE_ACCESSIBILITY_BINS), (value) =>
        format.current.formatValue ? format.current.formatValue(value) : formatChartNumber(value),
      );
      setRangeLabels((current) =>
        current.length === labels.length && current.every((label, index) => label === labels[index]) ? current : labels,
      );
    };
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, []);

  const [domain, setDomain] = useState<Domain | undefined>(undefined);
  const onDomain = useCallback((min: number, max: number) => setDomain({ min, max }), []);

  // The scrub label goes straight to the host: no render while a finger moves.
  const handleScrub = useCallback((time: number, value: number, phase: string) => {
    const view = host.current;
    const { formatValue: formatV, formatTime: formatT, onScrub: listener } = format.current;
    if (phase === "end") {
      if (view) view.scrubLabel = "";
      listener?.(null);
      return;
    }
    if (view) view.scrubLabel = `${formatV ? formatV(value) : formatChartNumber(value)} · ${formatT ? formatT(time) : formatLiveTime(time)}`;
    listener?.({ time, value });
  }, []);

  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  });
  const controller = useMemo<LiveLineActions>(
    () => ({ getState: () => latest.current, setWindow: (seconds: number) => changeWindow(seconds, "api") }),
    [changeWindow],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const value = latestValue === null ? "" : (formatValue?.(latestValue) ?? formatChartNumber(latestValue));
  const spoken = summary ?? value;
  const windowOptions = windows?.filter((entry) => Number.isFinite(entry.seconds) && entry.seconds > 0);
  useAgentControl(agentId, {
    component: "LiveLine",
    role: "image",
    name: label,
    value: latestValue,
    text: spoken,
    options: windowOptions?.map((entry) => ({ key: String(entry.seconds), name: entry.label })),
    actions: windowOptions?.length
      ? {
          setWindow: action(
            (args): args is { seconds: number } =>
              typeof args === "object" &&
              args !== null &&
              windowOptions.some((entry) => entry.seconds === (args as { seconds?: unknown }).seconds),
            ({ seconds }, source) => changeWindow(seconds, source),
          ),
        }
      : {},
  });

  const badgeOn = (badge ?? size !== "sm") !== false && single;
  const badgeVariant = typeof badge === "object" && badge.variant === "minimal" ? "minimal" : "accent";
  const placeholder = loading ? "loading" : "empty";
  const motionReduced = reducedMotion || !animating;

  const instance = useShallowStable<LiveInstance>({
    context: styled.context,
    style: styled.style,
    value,
    height: height ?? liveLineHeight(size),
    hostRef: bind,
    domain,
    windows: windowOptions?.length
      ? { label: windowsLabel ?? label, options: windowOptions, value: shownWindow, change: (seconds) => changeWindow(seconds, "user") }
      : undefined,
    host: {
      mark: "line",
      revision,
      paths: [],
      pathOffsets: [],
      areaFill: variant === "area" && single ? 1 : 0,
      areaOpacity: 0.22,
      baseline: 1,
      strokeWidth: 2,
      seriesDashes: [],
      pointX: [],
      pointY: [],
      markers: [],
      endDot: dot,
      pulse,
      shift: 0,
      shiftDuration: 0,
      bars: [],
      orientation: "vertical",
      barRadius: 0,
      slots: [],
      segments: [],
      ringThickness: 0,
      ringGap: 0,
      ringSweep: 1,
      gridY: [],
      gridX: [],
      references: [],
      bands: [],
      seriesColors,
      gridColor: grid,
      haloColor: tokens.colors.surface,
      crosshairColor: tokens.chart.crosshair,
      referenceColor,
      textColor: tokens.chart.axis,
      positiveColor: tokens.chart.positive,
      negativeColor: tokens.chart.negative,
      selectedIndex: -1,
      selectionRevision: 0,
      interaction: scrub ? "scrub" : "none",
      selectInterval: 1 / 30,
      onScrub: handleScrub,
      dimOpacity: 1,
      animateEntry: animating,
      revealDuration: tokens.motion.duration.reveal,
      changeDuration: tokens.motion.duration.valueChange,
      stagger: 0,
      reducedMotion: motionReduced,
      label,
      summary: spoken,
      pointLabels: rangeLabels,
      seriesNames: single ? [label] : Array.from({ length: seriesCount }, (_, index) => series?.[index]?.label ?? label),
      categoryLabels: [],
      values: [],
      valueMin: domain?.min ?? 0,
      valueMax: domain?.max ?? 1,
      source: "samples",
      samplesHandle: stream?.handle ?? bufferStore?.handle ?? 0,
      seriesCount,
      capacity: capacity + 2,
      visibleSamples: capacity,
      curve: "monotone",
      gridTicks: showGrid ? 3 : 0,
      sampleInterval: spacing,
      onDomain,
      accessibilityBins: LIVE_ACCESSIBILITY_BINS,
      edgeFade: fadeEdge ? 40 : 0,
      liveWindow: shownWindow,
      liveSmoothing: smoothing,
      livePaused: paused,
      liveExaggerate: exaggerate,
      liveMomentum: mode,
      momentumArrows: Boolean(momentum) && momentum !== "flat" && single,
      momentumColor: parts$.filter((part): part is "badge" | "line" => part !== "value"),
      badge: badgeOn ? badgeVariant : "none",
      badgeText: value,
      badgeTail: typeof badge === "object" ? badge.tail !== false : true,
      valueGuide: (valueGuide ?? badgeOn) && single,
      referenceValue: reference && Number.isFinite(reference.value) ? reference.value : Number.NaN,
      referenceLabel: reference?.label ?? "",
      placeholder,
      emptyText: emptyText ?? "",
      seriesHidden: Array.from({ length: seriesCount }, (_, index) => (hiddenSeries?.includes(index) ? 1 : 0)),
      badgeColor: badgeFill,
    },
  });

  const root = styled.style("root");
  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        {children ?? (
          <>
            {windowOptions?.length ? <Windows /> : null}
            <Plot />
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Plot = memo(function Plot(props: PartProps<LiveLinePart>) {
  const { instance, part } = parts.usePart(props, "plot");
  const plot = instance.style(part);
  return <ChartHost ref={instance.hostRef} {...instance.host} layout={{ height: instance.height, ...plot.layout }} />;
});

/** The newest value as text, hidden from assistive tech because the line already speaks it. */
const Value = memo(function Value({ children, ...props }: PartProps<LiveLinePart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "value");
  const { text } = instance.style(part);
  const content = children ?? instance.value;
  if (!content) return null;
  return (
    <Semantics accessibilityHidden>
      <NumberTicker value={content} text={text ?? {}} />
    </Semantics>
  );
});

/** Buttons that switch the time window, from `windows`. */
const Windows = memo(function Windows(props: PartProps<LiveLinePart>) {
  const { instance, part } = parts.usePart(props, "windows");
  const style = instance.style(part);
  const windows = instance.windows;
  if (!windows) return null;
  return (
    <SegmentedControl.Root
      label={windows.label}
      size="sm"
      layout={style.layout}
      value={String(windows.value)}
      onValueChange={(next: string) => windows.change(Number(next))}
      options={windows.options.map((entry) => ({ value: String(entry.seconds), label: entry.label }))}
    />
  );
});

export const LiveLine = { Root, Plot, Value, Windows };
