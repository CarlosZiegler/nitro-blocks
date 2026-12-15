import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { useStableCallback } from "../../core";
import { seriesLength, type ChartSeries, type Curve, type DomainOptions, type Reduction } from "../../charts";
import { ACCESSIBILITY_BINS, LARGE_SERIES_POINTS } from "../../charts/ui/samples";
import { useSampleUpload } from "../../charts/ui/sample-upload";
import type { NativeChartView } from "../../native/chart/NativeChartView.nitro";
import {
  cartesianDefaults,
  colorOf,
  withAlpha,
  createCartesianParts,
  resolveSeries,
  type CartesianInstance,
  type CartesianPart,
  type ChartStatus,
} from "../../charts/ui/cartesian";
import { gutterWidth } from "../../charts/ui/model";
import {
  isIndexArgs,
  selectionReason,
  useChartSelection,
  type ChartSelectionDetails,
} from "../../charts/ui/selection";
import { usePartStyles, useShallowStable, type PartProps, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import {
  buildLineModel,
  lineChartHeight,
  type LineBand,
  type LineChartActions,
  type LineChartSize,
  type LineChartState,
  type LineChartVariant,
  type LineMarker,
  type LineReference,
} from "./primitive";

export type LineChartPart = CartesianPart;
type LineChartStyles = PartStyles<LineChartPart, LineChartVariant, LineChartSize, LineChartState>;

export type LineChartProps = Pick<SharedViewProps, "layout"> & {
  /** Accessible name of the chart, localized. Required. */
  label: string;
  /** What VoiceOver and TalkBack read before a point is selected, localized. */
  summary?: string;
  /** One localized label per point, shown on the x axis and in the tooltip. */
  categories: readonly string[];
  series: readonly ChartSeries[];
  /** `area` fills under each line. */
  variant?: LineChartVariant;
  /** Plot height: 140, 200 or 260. */
  size?: LineChartSize;
  /** A plot height in points, instead of `size`. */
  height?: number;
  curve?: Curve;
  /** `gradient` fades toward the baseline; `solid` keeps one tint. */
  fill?: "gradient" | "solid";
  strokeWidth?: number;
  yDomain?: DomainOptions;
  references?: readonly LineReference[];
  bands?: readonly LineBand[];
  markers?: readonly LineMarker[];
  /** A dot on the last point of the first series. */
  endDot?: boolean;
  /** Draws the value axis on the left. */
  showYAxis?: boolean;
  /** Draws horizontal grid lines at the ticks. */
  showGrid?: boolean;
  maxXLabels?: number;
  status?: ChartStatus;
  /** Localized text for the empty and error states, and spoken while loading. */
  statusText?: string;
  formatValue?: (value: number, series: ChartSeries) => string;
  /** Spoken label of a point; defaults to the category and each series' value. */
  formatPoint?: (index: number) => string;
  selectedIndex?: number | null;
  defaultSelectedIndex?: number | null;
  onSelectionChange?: (index: number | null, details: ChartSelectionDetails) => void;
  /** `scrub` follows a finger and clears on lift; `none` turns touch off. */
  interaction?: "scrub" | "none";
  /** Draw the line in on first appearance and animate data changes. Reduced motion always wins. */
  animating?: boolean;
  styles?: LineChartStyles;
  api?: Controller<LineChartActions>;
  agentId?: string;
  /**
   * `samples` hands the values to the native host once and lets it reduce them to the screen;
   * `geometry` sends path data. `auto` switches to samples above 2,000 points per series.
   */
  rendering?: "auto" | "geometry" | "samples";
  /** How a series denser than the screen is reduced when drawing from samples. */
  reduction?: Reduction;
  /** Legend items hide and show their series. Default true with more than one series. */
  toggleSeries?: boolean;
  /** Series keys hidden at first. */
  defaultHiddenSeries?: readonly string[];
  /** Hidden series keys, controlled; pair with `onSeriesToggle`. */
  hiddenSeries?: readonly string[];
  /** Called when a legend item hides or shows a series. */
  onSeriesToggle?: (key: string, visible: boolean) => void;
  /** Spoken hint of a legend item, localized, such as "Shows or hides the series". */
  legendHint?: string;
  /** Opacity of the line right of the crosshair while scrubbing; 1 keeps it. Default 0.35. */
  scrubFade?: number;
  /** `glass` puts the tooltip on Liquid Glass where the theme has it. */
  tooltipVariant?: "opaque" | "glass";
  /** The native host, for benchmarks and tests. */
  hostRef?: Ref<NativeChartView>;
  children?: ReactNode;
};

const parts = createCartesianParts<LineChartVariant, LineChartSize>("LineChart");
const defaults = cartesianDefaults<LineChartVariant, LineChartSize>();
let revisions = 0;

export function useLineChartPart(props: PartProps<LineChartPart>, defaultPart: LineChartPart) {
  const { instance, part } = parts.parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  label,
  summary,
  categories,
  series,
  variant = "line",
  size = "md",
  height,
  curve = "monotone",
  fill = "gradient",
  strokeWidth = 2.25,
  yDomain,
  references,
  bands,
  markers,
  endDot = false,
  showYAxis = true,
  showGrid = true,
  maxXLabels,
  status = "ready",
  statusText,
  formatValue,
  formatPoint,
  selectedIndex,
  defaultSelectedIndex,
  onSelectionChange,
  interaction = "scrub",
  animating = true,
  styles,
  layout,
  api,
  agentId,
  rendering = "auto",
  reduction = "auto",
  toggleSeries,
  defaultHiddenSeries,
  hiddenSeries,
  onSeriesToggle,
  legendHint,
  scrubFade = 0.35,
  tooltipVariant = "opaque",
  hostRef,
  children,
}: LineChartProps) {
  const { tokens, reducedMotion } = useTheme();
  const resolved = useMemo(() => resolveSeries(series, tokens), [series, tokens]);
  const [localHidden, setHidden] = useState<ReadonlySet<string>>(() => new Set(defaultHiddenSeries ?? []));
  // A controlled list: pass a new array only when it changes, so the geometry is not rebuilt.
  const controlled = useMemo(() => (hiddenSeries ? new Set(hiddenSeries) : undefined), [hiddenSeries]);
  const hidden = controlled ?? localHidden;
  const toggle = useCallback(
    (key: string) => {
      const visible = hidden.has(key);
      if (!visible && hidden.size >= resolved.length - 1) return;
      onSeriesToggle?.(key, visible);
      if (controlled) return;
      setHidden((current) => {
        const next = new Set(current);
        if (visible) next.delete(key);
        else next.add(key);
        return next;
      });
    },
    [hidden, controlled, onSeriesToggle, resolved.length],
  );
  const pointCount = Math.max(seriesLength(series), status === "ready" ? categories.length : 0);
  const large = status === "ready" && (rendering === "samples" || (rendering === "auto" && pointCount > LARGE_SERIES_POINTS));
  const model = useMemo(
    () =>
      buildLineModel({
        categories,
        series: resolved,
        status,
        curve,
        yDomain,
        references,
        bands,
        markers,
        formatValue,
        formatPoint,
        maxXLabels,
        samples: large,
        hidden,
      }),
    [categories, resolved, status, curve, yDomain, references, bands, markers, formatValue, formatPoint, maxXLabels, large, hidden],
  );
  const upload = useSampleUpload(large, resolved, model.count, hostRef);
  const selection = useChartSelection({ count: model.count, selectedIndex, defaultSelectedIndex, onSelectionChange });
  const state = { selected: selection.selected, status, series: resolved.length };
  const styled = usePartStyles(tokens, variant, size, state, defaults, styles, "lineChart");
  const grid = colorOf(styled.style("grid").style, "borderColor") ?? tokens.chart.grid;
  const crosshair = styled.style("crosshair").style;
  const loading = status === "loading";

  // A new revision only when what the host draws changes; selection never re-runs an animation.
  const revision = useMemo(() => ++revisions, [model, grid, variant, fill, strokeWidth, endDot, loading, tokens, large]);

  const onSelect = useStableCallback((index: number, _x: number, phase: string) => {
    selection.change(index, { source: "user", reason: selectionReason(phase) });
  });

  const latest = useRef({ selection, model, status, count: resolved.length });
  useLayoutEffect(() => {
    latest.current = { selection, model, status, count: resolved.length };
  });
  const controller = useMemo<LineChartActions>(
    () => ({
      selectPoint: (index, source = "api") => latest.current.selection.change(index, { source, reason: "action" }),
      clearSelection: (source = "api") => latest.current.selection.change(-1, { source, reason: "action" }),
      getState: () => {
        const { selection: current, model: m, status: s, count } = latest.current;
        return { selected: current.selected < 0 ? null : current.selected, count: m.count, series: count, status: s };
      },
    }),
    [],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const spoken = summary ?? (statusText && status !== "ready" ? statusText : "");
  const selectedText = selection.selected >= 0 ? model.pointLabels[selection.selected] : undefined;
  useAgentControl(agentId, {
    component: "LineChart",
    role: "image",
    name: label,
    value: selection.selected >= 0 ? selection.selected : null,
    text: selectedText ?? spoken,
    range: model.count ? { min: 0, max: model.count - 1, step: 1 } : undefined,
    state: { busy: loading },
    options: model.pointLabels.map((name, index) => ({ key: String(index), name })),
    actions:
      status === "ready" && model.count
        ? {
            selectPoint: action(isIndexArgs, ({ index }, source) => controller.selectPoint(index, source)),
            clearSelection: action(noArgs, (_args, source) => controller.clearSelection(source)),
          }
        : {},
  });

  const plotHeight = height ?? lineChartHeight(size);
  const fixedGutter = styles?.yAxis ? (styled.style("yAxis").layout?.width as number | undefined) : undefined;
  const yAxisWidth = showYAxis ? (fixedGutter ?? gutterWidth(model.ticks.map((tick) => tick.text))) : 0;
  const readoutIndex = selection.selected >= 0 ? selection.selected : model.lastIndex;
  const readout = readoutIndex >= 0 ? model.valueText(0, readoutIndex) ?? "" : "";
  const colors = loading ? [tokens.chart.track] : resolved.map((entry) => entry.color);

  const instance = useShallowStable<CartesianInstance<LineChartVariant, LineChartSize>>({
    context: styled.context,
    style: styled.style,
    label,
    status,
    statusText,
    categories,
    series: resolved,
    positions: model.positions,
    ticks: showGrid || showYAxis ? model.ticks : [],
    labelIndices: model.labelIndices,
    horizontal: false,
    height: plotHeight,
    yAxisWidth,
    selected: selection.selected,
    valueText: model.valueText,
    readout,
    valueLabels: [],
    hostRef: upload.bind,
    hidden,
    toggleSeries: (toggleSeries ?? resolved.length > 1) ? toggle : undefined,
    legendHint,
    agentId,
    tooltipVariant,
    referenceLabels: model.referenceLabels,
    host: {
      mark: "line",
      revision,
      paths: model.paths,
      pathOffsets: model.pathOffsets,
      areaFill: variant === "area" && !loading ? (fill === "solid" ? 2 : 1) : 0,
      areaOpacity: fill === "solid" ? 0.14 : 0.26,
      baseline: 1,
      strokeWidth: loading ? 2 : strokeWidth,
      seriesDashes: [],
      pointX: model.positions,
      pointY: model.pointY,
      markers: model.markers,
      endDot: endDot && !loading,
      pulse: false,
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
      gridY: showGrid ? model.ticks.map((tick) => tick.at) : [],
      gridX: [],
      references: model.references,
      bands: model.bands,
      seriesColors: colors,
      gridColor: grid,
      referenceColor: tokens.chart.axis,
      bandColor: withAlpha(tokens.chart.grid, 0x80),
      crosshairColor: colorOf(crosshair, "borderColor") ?? tokens.chart.crosshair,
      haloColor: colorOf(crosshair, "background") ?? tokens.colors.surface,
      selectedIndex: selection.selected,
      selectionRevision: selection.settled,
      interaction: status === "ready" && model.count ? interaction : "none",
      dimOpacity: 1,
      animateEntry: animating,
      revealDuration: tokens.motion.duration.reveal,
      changeDuration: tokens.motion.spring.smooth.duration,
      stagger: tokens.motion.duration.stagger,
      reducedMotion: reducedMotion || !animating,
      label,
      summary: spoken,
      pointLabels: model.pointLabels,
      seriesNames: resolved.map((entry) => entry.label),
      categoryLabels: categories,
      values: model.values,
      valueMin: model.axis.min,
      valueMax: model.axis.max,
      onSelect,
      source: large ? "samples" : "geometry",
      samplesHandle: upload.handle,
      seriesCount: resolved.length,
      curve,
      reduction,
      domainMin: model.axis.min,
      domainMax: model.axis.max,
      accessibilityBins: large ? ACCESSIBILITY_BINS : 0,
      selectInterval: large ? 1 / 30 : 0,
      seriesHidden: resolved.map((entry) => (hidden.has(entry.key) ? 1 : 0)),
      scrubFade: interaction === "scrub" ? scrubFade : 1,
      gridDash: 3,
    },
  });

  const root = styled.style("root");
  return (
    <parts.parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        {children ?? (
          <>
            <parts.Plot />
            <parts.XAxis />
            {resolved.length > 1 ? <parts.Legend /> : null}
          </>
        )}
      </View>
    </parts.parts.Provider>
  );
}

export const LineChart = {
  Root,
  Plot: parts.Plot,
  XAxis: parts.XAxis,
  YAxis: parts.YAxis,
  Tooltip: parts.Tooltip,
  Legend: parts.Legend,
  Value: parts.Value,
  Status: parts.Status,
};
