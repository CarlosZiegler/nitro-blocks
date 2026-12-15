import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import type { BarOrientation, ChartSeries, DomainOptions } from "../../charts";
import {
  cartesianDefaults,
  colorOf,
  createCartesianParts,
  resolveSeries,
  type CartesianInstance,
  type CartesianPart,
  type ChartStatus,
} from "../../charts/ui/cartesian";
import { gutterWidth } from "../../charts/ui/model";
import { isIndexArgs, selectionReason, useChartSelection, type ChartSelectionDetails } from "../../charts/ui/selection";
import { usePartStyles, useShallowStable, type PartProps, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import {
  barChartHeight,
  buildBarModel,
  type BarChartActions,
  type BarChartSize,
  type BarChartState,
  type BarChartVariant,
} from "./primitive";

export type BarChartPart = CartesianPart;
type BarChartStyles = PartStyles<BarChartPart, BarChartVariant, BarChartSize, BarChartState>;

export type BarChartProps = Pick<SharedViewProps, "layout"> & {
  /** Accessible name of the chart, localized. Required. */
  label: string;
  /** What VoiceOver and TalkBack read before a bar is selected, localized. */
  summary?: string;
  /** One localized label per category. */
  categories: readonly string[];
  series: readonly ChartSeries[];
  /** `grouped` or `stacked`. */
  variant?: BarChartVariant;
  /** Plot height: 140, 200 or 260. */
  size?: BarChartSize;
  /** A plot height in points, instead of `size`. */
  height?: number;
  orientation?: BarOrientation;
  /** Corner radius of the bar ends, in points. */
  radius?: number;
  /** `squircle` (default) eases the corners into the sides like iOS continuous corners; `round` is circular. */
  corner?: "round" | "squircle";
  /** Round the baseline end too. */
  roundBase?: boolean;
  /** Share of each category step left empty between categories. */
  gap?: number;
  yDomain?: DomainOptions;
  references?: readonly { value: number; label?: string }[];
  /** Print each value at the end of its bar (or the total of a stack). */
  showValues?: boolean;
  showValueAxis?: boolean;
  showGrid?: boolean;
  maxLabels?: number;
  status?: ChartStatus;
  statusText?: string;
  formatValue?: (value: number, series: ChartSeries) => string;
  formatPoint?: (index: number) => string;
  selectedIndex?: number | null;
  defaultSelectedIndex?: number | null;
  onSelectionChange?: (index: number | null, details: ChartSelectionDetails) => void;
  /** `tap` selects and keeps a category (dragging across also works); `scrub` clears on lift; `none` turns touch off. */
  interaction?: "tap" | "scrub" | "none";
  animating?: boolean;
  styles?: BarChartStyles;
  api?: Controller<BarChartActions>;
  agentId?: string;
  children?: ReactNode;
};

const parts = createCartesianParts<BarChartVariant, BarChartSize>("BarChart");
const defaults = cartesianDefaults<BarChartVariant, BarChartSize>();
let revisions = 0;

export function useBarChartPart(props: PartProps<BarChartPart>, defaultPart: BarChartPart) {
  const { instance, part } = parts.parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  label,
  summary,
  categories,
  series,
  variant = "grouped",
  size = "md",
  height,
  orientation = "vertical",
  radius = 6,
  corner = "squircle",
  roundBase = false,
  gap,
  yDomain,
  references,
  showValues = false,
  showValueAxis = true,
  showGrid = true,
  maxLabels,
  status = "ready",
  statusText,
  formatValue,
  formatPoint,
  selectedIndex,
  defaultSelectedIndex,
  onSelectionChange,
  interaction = "tap",
  animating = true,
  styles,
  layout,
  api,
  agentId,
  children,
}: BarChartProps) {
  const { tokens, reducedMotion } = useTheme();
  const horizontal = orientation === "horizontal";
  const resolved = useMemo(() => resolveSeries(series, tokens), [series, tokens]);
  const model = useMemo(
    () =>
      buildBarModel({
        categories,
        series: resolved,
        status,
        layout: variant,
        orientation,
        yDomain,
        references,
        formatValue,
        formatPoint,
        maxLabels,
        gap,
        roundBase,
        valueHeadroom: showValues,
      }),
    [categories, resolved, status, variant, orientation, yDomain, references, formatValue, formatPoint, maxLabels, gap, roundBase, showValues],
  );
  const selection = useChartSelection({ count: model.count, selectedIndex, defaultSelectedIndex, onSelectionChange });
  const state = { selected: selection.selected, status, series: resolved.length };
  const styled = usePartStyles(tokens, variant, size, state, defaults, styles, "barChart");
  const grid = colorOf(styled.style("grid").style, "borderColor") ?? tokens.chart.grid;
  const loading = status === "loading";
  const revision = useMemo(() => ++revisions, [model, grid, radius, corner, loading, tokens]);

  const onSelect = useStableCallback((index: number, _x: number, phase: string) => {
    selection.change(index, { source: "user", reason: selectionReason(phase) });
  });

  const latest = useRef({ selection, model, status, count: resolved.length });
  useLayoutEffect(() => {
    latest.current = { selection, model, status, count: resolved.length };
  });
  const controller = useMemo<BarChartActions>(
    () => ({
      selectBar: (index, source = "api") => latest.current.selection.change(index, { source, reason: "action" }),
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
    component: "BarChart",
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
            selectBar: action(isIndexArgs, ({ index }, source) => controller.selectBar(index, source)),
            clearSelection: action(noArgs, (_args, source) => controller.clearSelection(source)),
          }
        : {},
  });

  const plotHeight = height ?? barChartHeight(size);
  const fixedGutter = styles?.yAxis ? (styled.style("yAxis").layout?.width as number | undefined) : undefined;
  // Horizontal bars put the categories in the gutter; they need more room than numbers.
  const gutter = horizontal
    ? gutterWidth(model.labelIndices.map((index) => categories[index] ?? ""), 40, 110)
    : gutterWidth(model.ticks.map((tick) => tick.text));
  const yAxisWidth = horizontal || showValueAxis ? (fixedGutter ?? gutter) : 0;
  const readout = selection.selected >= 0 ? model.valueText(0, selection.selected) ?? "" : "";

  const instance = useShallowStable<CartesianInstance<BarChartVariant, BarChartSize>>({
    context: styled.context,
    style: styled.style,
    label,
    status,
    statusText,
    categories,
    series: resolved,
    positions: model.slots,
    ticks: showGrid || showValueAxis ? model.ticks : [],
    labelIndices: model.labelIndices,
    horizontal,
    height: plotHeight,
    yAxisWidth,
    selected: selection.selected,
    valueText: model.valueText,
    readout,
    valueLabels: showValues ? model.valueLabels : [],
    host: {
      mark: "bar",
      revision,
      paths: [],
      pathOffsets: [],
      areaFill: 0,
      areaOpacity: 0,
      baseline: 1,
      strokeWidth: 0,
      seriesDashes: [],
      pointX: [],
      pointY: [],
      markers: [],
      endDot: false,
      pulse: false,
      shift: 0,
      shiftDuration: 0,
      bars: model.bars,
      orientation,
      barRadius: radius,
      barCorner: corner,
      gridDash: 3,
      slots: model.slots,
      segments: [],
      ringThickness: 0,
      ringGap: 0,
      ringSweep: 1,
      gridY: showGrid && !horizontal ? model.ticks.map((tick) => tick.at) : [],
      gridX: showGrid && horizontal ? model.ticks.map((tick) => tick.at) : [],
      references: model.references,
      bands: [],
      seriesColors: loading ? [tokens.chart.track] : resolved.map((entry) => entry.color),
      gridColor: grid,
      referenceColor: tokens.chart.axis,
      bandColor: tokens.chart.grid,
      crosshairColor: tokens.chart.crosshair,
      haloColor: tokens.colors.surface,
      selectedIndex: selection.selected,
      selectionRevision: selection.settled,
      interaction: status === "ready" && model.count ? interaction : "none",
      dimOpacity: 0.35,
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

export const BarChart = {
  Root,
  Plot: parts.Plot,
  XAxis: parts.XAxis,
  YAxis: parts.YAxis,
  Tooltip: parts.Tooltip,
  ValueLabels: parts.ValueLabels,
  Legend: parts.Legend,
  Value: parts.Value,
  Status: parts.Status,
};
