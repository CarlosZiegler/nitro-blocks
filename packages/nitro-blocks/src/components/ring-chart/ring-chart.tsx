import { memo, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import type { RingSlice } from "../../charts";
import { colorOf, withAlpha } from "../../charts/ui/cartesian";
import { isIndexArgs, selectionReason, useChartSelection, type ChartSelectionDetails } from "../../charts/ui/selection";
import { ChartHost, type NativeChartProps } from "../../native/chart/chart-view";
import { PressableFeedback } from "../pressable-feedback";
import { Semantics } from "../../native/semantics";
import { ShimmerHost } from "../../native/skeleton/shimmer-view";
import { NumberTicker } from "../../charts/ui/ticker";
import type { ChartStatus } from "../../charts/ui/model";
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
  buildRingModel,
  ringChartMetrics,
  ringChartPrimitive,
  type RingChartActions,
  type RingChartSize,
  type RingChartState,
  type RingChartVariant,
} from "./primitive";

export type RingChartPart = (typeof ringChartPrimitive.parts)[number];
type RingChartStyles = PartStyles<RingChartPart, RingChartVariant, RingChartSize, RingChartState>;

export type RingChartProps = Pick<SharedViewProps, "layout"> & {
  /** Accessible name, localized. Required. */
  label: string;
  /** Spoken before a segment is selected, localized. */
  summary?: string;
  data: readonly RingSlice[];
  /** A total larger than the sum leaves the rest of the ring empty, like a progress ring. */
  total?: number;
  /** `half` draws a semicircle over the top. */
  variant?: RingChartVariant;
  size?: RingChartSize;
  /** Ring width in points, instead of the size's. */
  thickness?: number;
  /** Points of space between segments. */
  gap?: number;
  /** Caption in the center while nothing is selected, localized, such as "Total". */
  totalLabel?: string;
  formatValue?: (value: number) => string;
  /** Spoken label of a segment; defaults to its label, value and share. */
  formatSegment?: (index: number) => string;
  selectedIndex?: number | null;
  defaultSelectedIndex?: number | null;
  onSelectionChange?: (index: number | null, details: ChartSelectionDetails) => void;
  /** `tap` selects a segment and keeps it; `none` turns touch off. */
  interaction?: "tap" | "none";
  /** `loading` shows the track with a shimmer; `empty` and `error` show the track and `statusText`. */
  status?: ChartStatus;
  /** Localized text for the empty and error states, and spoken while loading. */
  statusText?: string;
  animating?: boolean;
  styles?: RingChartStyles;
  api?: Controller<RingChartActions>;
  agentId?: string;
  children?: ReactNode;
};

type RingInstance = {
  context: StyleContext<RingChartVariant, RingChartSize, RingChartState>;
  style: PartStyleResolver<RingChartPart>;
  data: readonly (RingSlice & { color: string })[];
  labels: readonly string[];
  percents: readonly number[];
  selected: number;
  value: string;
  caption: string;
  diameter: number;
  /** The hole's diameter, where the center content fits. */
  inner: number;
  half: boolean;
  status: ChartStatus;
  /** Roll the center number up from zero on first appearance. */
  rollIn: boolean;
  select: (index: number) => void;
  host: Omit<NativeChartProps, "layout">;
};

const parts = createParts<RingChartPart, RingInstance>("RingChart");
let revisions = 0;

const defaults: RingChartStyles = {
  root: ({ tokens }) => ({ layout: { alignItems: "center", gap: tokens.spacing.lg } }),
  ring: ({ tokens }) => ({ style: { background: tokens.chart.track } }),
  center: () => ({ layout: { alignItems: "center", justifyContent: "center", gap: 2 } }),
  value: ({ tokens, size }) => ({
    text: { ...textStyle(tokens, size === "sm" ? "headline" : size === "lg" ? "title1" : "title2", tokens.colors.foreground), numberOfLines: 1 },
  }),
  caption: ({ tokens }) => ({ text: { ...textStyle(tokens, "caption1", tokens.colors.muted), numberOfLines: 1, textAlign: "center" } }),
  legend: ({ tokens }) => ({ layout: { alignSelf: "stretch", gap: tokens.spacing.xs } }),
  legendItem: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm, minHeight: 32 } }),
  swatch: () => ({ layout: { width: 10, height: 10 }, style: { cornerRadius: 5 } }),
  legendLabel: ({ tokens }) => ({ layout: { flex: 1 }, text: { ...textStyle(tokens, "subheadline", tokens.colors.foreground), numberOfLines: 1 } }),
  legendValue: ({ tokens }) => ({ text: { ...textStyle(tokens, "subheadline", tokens.colors.muted), numberOfLines: 1 } }),
};

export function useRingChartPart(props: PartProps<RingChartPart>, defaultPart: RingChartPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  label,
  summary,
  data,
  total,
  variant = "ring",
  size = "md",
  thickness,
  gap = 3,
  totalLabel,
  formatValue,
  formatSegment,
  selectedIndex,
  defaultSelectedIndex,
  onSelectionChange,
  interaction = "tap",
  status = "ready",
  statusText,
  animating = true,
  styles,
  layout,
  api,
  agentId,
  children,
}: RingChartProps) {
  const { tokens, reducedMotion } = useTheme();
  const model = useMemo(() => buildRingModel({ data, total, formatValue, formatSegment }), [data, total, formatValue, formatSegment]);
  const colored = useMemo(
    () => data.map((slice, index) => ({ ...slice, color: slice.color ?? tokens.chart.series[index % tokens.chart.series.length]! })),
    [data, tokens],
  );
  const selection = useChartSelection({ count: data.length, selectedIndex, defaultSelectedIndex, onSelectionChange });
  const styled = usePartStyles(tokens, variant, size, { selected: selection.selected, count: data.length }, defaults, styles, "ringChart");
  const track = colorOf(styled.style("ring").style, "background") ?? tokens.chart.track;
  const metrics = ringChartMetrics(size);
  const half = variant === "half";
  const revision = useMemo(() => ++revisions, [model, colored, track, half, thickness, gap, size]);

  const onSelect = useStableCallback((index: number, _x: number, phase: string) => {
    selection.change(index, { source: "user", reason: selectionReason(phase) });
  });
  const select = useStableCallback((index: number) => {
    selection.change(index === selection.selected ? -1 : index, { source: "user", reason: "tap" });
  });

  const latest = useRef({ selection, model });
  useLayoutEffect(() => {
    latest.current = { selection, model };
  });
  const controller = useMemo<RingChartActions>(
    () => ({
      selectSegment: (index, source = "api") => latest.current.selection.change(index, { source, reason: "action" }),
      clearSelection: (source = "api") => latest.current.selection.change(-1, { source, reason: "action" }),
      getState: () => {
        const { selection: current, model: m } = latest.current;
        return { selected: current.selected < 0 ? null : current.selected, count: m.values.length, total: m.sum };
      },
    }),
    [],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const selected = selection.selected;
  const ready = status === "ready";
  const spoken = summary ?? (statusText && !ready ? statusText : "");
  useAgentControl(agentId, {
    component: "RingChart",
    role: "image",
    name: label,
    value: selected >= 0 ? selected : null,
    text: selected >= 0 ? model.labels[selected] : spoken,
    options: data.map((slice, index) => ({ key: slice.key, name: model.labels[index] ?? slice.label })),
    actions: data.length
      ? {
          selectSegment: action(isIndexArgs, ({ index }, source) => controller.selectSegment(index, source)),
          clearSelection: action(noArgs, (_args, source) => controller.clearSelection(source)),
        }
      : {},
  });

  const value = !ready ? "" : selected >= 0 ? model.format(data[selected]!.value) : model.format(total ?? model.sum);
  const caption = !ready ? (status === "loading" ? "" : (statusText ?? "")) : selected >= 0 ? data[selected]!.label : (totalLabel ?? "");
  const diameter = metrics.diameter;
  const instance = useShallowStable<RingInstance>({
    context: styled.context,
    style: styled.style,
    data: colored,
    labels: model.labels,
    percents: model.percents,
    selected,
    value,
    caption,
    diameter,
    inner: diameter - 2 * (thickness ?? metrics.thickness) - 8,
    half,
    status,
    rollIn: animating && !reducedMotion,
    select,
    host: {
      mark: "ring",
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
      bars: [],
      orientation: "vertical",
      barRadius: 0,
      slots: [],
      segments: ready ? model.segments : [],
      ringThickness: thickness ?? metrics.thickness,
      ringGap: gap,
      ringSweep: half ? 0.5 : 1,
      gridY: [],
      gridX: [],
      references: [],
      bands: [],
      seriesColors: colored.map((slice) => slice.color),
      trackColor: track,
      haloColor: tokens.colors.surface,
      selectedIndex: selected,
      selectionRevision: selection.settled,
      interaction: data.length && ready ? interaction : "none",
      dimOpacity: 0.35,
      animateEntry: animating,
      revealDuration: tokens.motion.duration.reveal,
      changeDuration: tokens.motion.spring.smooth.duration,
      stagger: tokens.motion.duration.stagger,
      reducedMotion: reducedMotion || !animating,
      label,
      summary: spoken,
      pointLabels: model.labels,
      seriesNames: [label],
      categoryLabels: data.map((slice) => slice.label),
      values: model.values.map((entry) => (Number.isFinite(entry) ? entry : Number.NaN)),
      valueMin: 0,
      valueMax: Math.max(...model.values.filter(Number.isFinite), 1),
      onSelect,
    },
  });

  const root = styled.style("root");
  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        {children ?? (
          <>
            <Ring />
            <Legend />
          </>
        )}
      </View>
    </parts.Provider>
  );
}

/** The native ring with the center content laid over it. Children replace the default center. */
const Ring = memo(function Ring({ children, ...props }: PartProps<RingChartPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "ring");
  const ring = instance.style(part);
  const height = instance.half ? instance.diameter / 2 + 12 : instance.diameter;
  return (
    <View layout={{ width: instance.diameter, height, ...ring.layout }}>
      <ChartHost {...instance.host} layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      {instance.status === "loading" ? (
        <ShimmerHost
          animating={!instance.host.reducedMotion}
          cycleDuration={instance.context.tokens.motion.duration.shimmerCycle}
          highlightColor={withAlpha(instance.context.tokens.colors.surface, 0xaa)}
          layout={{ position: "absolute", top: 0, left: 0, width: instance.diameter, height: instance.diameter }}
          style={{ cornerRadius: instance.diameter / 2 }}
        />
      ) : null}
      <Semantics
        accessibilityHidden
        layout={{
          position: "absolute",
          left: 0,
          right: 0,
          top: instance.half ? undefined : 0,
          bottom: 0,
          alignItems: "center",
          justifyContent: instance.half ? "flex-end" : "center",
          padding: instance.half ? 4 : 0,
        }}
      >
        {children ?? <Center />}
      </Semantics>
    </View>
  );
});

const Center = memo(function Center({ children, ...props }: PartProps<RingChartPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "center");
  const center = instance.style(part);
  return (
    <View layout={{ maxWidth: instance.inner * 0.86, ...center.layout }} style={center.style}>
      {children ?? (
        <>
          <Value />
          <Caption />
        </>
      )}
    </View>
  );
});

const Value = memo(function Value({ children, ...props }: PartProps<RingChartPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "value");
  const { text } = instance.style(part);
  const content = children ?? instance.value;
  if (!content) return null;
  // The total counts up as the ring sweeps open, and rolls to each selected value.
  return <NumberTicker value={content} text={text ?? {}} rollIn={instance.rollIn} />;
});

const Caption = memo(function Caption({ children, ...props }: PartProps<RingChartPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "caption");
  const content = children ?? instance.caption;
  if (!content) return null;
  const { text } = instance.style(part);
  return <Text {...text}>{content}</Text>;
});

/** One row per segment with its color, label and share. Rows select their segment. */
const Legend = memo(function Legend(props: PartProps<RingChartPart>) {
  const { instance, part } = parts.usePart(props, "legend");
  const legend = instance.style(part);
  const item = instance.style("legendItem");
  const swatch = instance.style("swatch");
  const name = instance.style("legendLabel");
  const share = instance.style("legendValue");
  return (
    <View layout={legend.layout} style={legend.style}>
      {instance.data.map((slice, index) => (
        <PressableFeedback.Root
          key={slice.key}
          label={instance.labels[index] ?? slice.label}
          feedback="opacity"
          haptic="none"
          onPress={() => instance.select(index)}
        >
          <View
            layout={item.layout}
            style={{ ...item.style, opacity: instance.selected < 0 || instance.selected === index ? 1 : 0.45 }}
          >
            <View layout={swatch.layout} style={{ ...swatch.style, background: slice.color }} />
            <View layout={name.layout}>
              <Text {...name.text}>{slice.label}</Text>
            </View>
            <Text {...share.text}>{`${instance.percents[index] ?? 0}%`}</Text>
          </View>
        </PressableFeedback.Root>
      ))}
    </View>
  );
});

export const RingChart = { Root, Ring, Center, Value, Caption, Legend };
