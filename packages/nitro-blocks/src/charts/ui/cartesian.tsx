/**
 * The frame shared by the line and bar charts: value and category axes, the plot with the native
 * host, the tooltip, the legend, the value readout and the status overlay. Each family binds these
 * to its own parts context through `createCartesianParts`, so `styles` stay typed per family.
 */
import { memo, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { Application, Text, View, processColor, type Animator, type ColorValue, type LayoutLength } from "nitro-ui-renderer";
import { withBoxShadow } from "../../native/layout/box-shadow";
import { ChartHost, type NativeChartProps } from "../../native/chart/chart-view";
import type { NativeChartView } from "../../native/chart/NativeChartView.nitro";
import { Semantics } from "../../native/semantics";
import type { NativeSemanticsView } from "../../native/semantics/NativeSemanticsView.nitro";
import { ShimmerHost } from "../../native/skeleton/shimmer-view";
import { PressableFeedback } from "../../components/pressable-feedback/pressable-feedback";
import { GlassSurface } from "../../components/glass-surface/glass-surface";
import { Icon } from "../../native/icon";
import { NumberTicker } from "./ticker";
import {
  createParts,
  type NativePartStyle,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { motionCurve, textStyle, type ResolvedThemeTokens } from "../../theme";
import type { ChartSeries } from "../geometry";
import type { CartesianPart, CartesianState, ChartStatus, ResolvedSeries } from "./model";

export * from "./model";

export type CartesianInstance<Variant extends string, Size extends string> = {
  context: StyleContext<Variant, Size, CartesianState>;
  style: PartStyleResolver<CartesianPart>;
  label: string;
  status: ChartStatus;
  statusText: string | undefined;
  categories: readonly string[];
  series: readonly ResolvedSeries[];
  /** Category or point positions along the category axis, unit space. */
  positions: readonly number[];
  /** Tick values and their unit positions along the value axis, already thinned. */
  ticks: readonly { value: number; at: number; text: string }[];
  /** Category label indices worth showing without overlap. */
  labelIndices: readonly number[];
  horizontal: boolean;
  height: number;
  yAxisWidth: number;
  selected: number;
  /** Text of each series' value at an index, or undefined for a gap. */
  valueText: (seriesIndex: number, index: number) => string | undefined;
  /** Text of the readout: the selected point, or the last point of the first series. */
  readout: string;
  /** Overlay positions for value labels: unit x, unit y, text. */
  /** `side` 1 puts the label past a positive end, -1 past a negative end. */
  valueLabels: readonly { key: string; x: number; y: number; text: string; side: 1 | -1 }[];
  host: Omit<NativeChartProps, "layout">;
  /** The native host, for benchmarks and tests. */
  hostRef?: Ref<NativeChartView>;
  /** Keys of hidden series. */
  hidden?: ReadonlySet<string>;
  /** Shows or hides a series from the legend; absent when the legend is not interactive. */
  toggleSeries?: (key: string) => void;
  /** Spoken hint of a legend item, localized by the app. */
  legendHint?: string;
  /** The chart's agent id; legend items register as `<agentId>-legend-<series key>`. */
  agentId?: string;
  /** `opaque` (default) or `glass`: Liquid Glass behind the tooltip where the theme has it. */
  tooltipVariant?: "opaque" | "glass";
  /** Labels of reference lines: unit position along the value axis and text. */
  referenceLabels?: readonly { at: number; text: string }[];
};

type AnyInstance = CartesianInstance<string, string>;

export function cartesianDefaults<Variant extends string, Size extends string>(): PartStyles<
  CartesianPart,
  Variant,
  Size,
  CartesianState
> {
  return {
    root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
    plot: () => ({ layout: { flexDirection: "row" } }),
    grid: ({ tokens }) => ({ style: { borderColor: tokens.chart.grid } }),
    crosshair: ({ tokens }) => ({ style: { borderColor: tokens.chart.crosshair, background: tokens.colors.surface } }),
    xAxis: () => ({ layout: { height: 16 } }),
    yAxis: () => ({}),
    axisLabel: ({ tokens }) => ({ text: { ...textStyle(tokens, "caption2", tokens.chart.axis), numberOfLines: 1 } }),
    tooltip: ({ tokens }) => ({
      layout: { paddingHorizontal: 10, paddingVertical: 8, gap: 4, minWidth: 96 },
      style: {
        background: tokens.colors.overlay,
        cornerRadius: tokens.radius.md,
        borderWidth: 1,
        borderColor: withAlpha(tokens.colors.separator, 0x33),
        boxShadow: tokens.shadow.overlay,
      },
    }),
    tooltipTitle: ({ tokens }) => ({ text: { ...textStyle(tokens, "caption1", tokens.colors.muted), numberOfLines: 1 } }),
    tooltipRow: () => ({ layout: { flexDirection: "row", alignItems: "center", gap: 6 } }),
    tooltipValue: ({ tokens }) => ({
      text: { ...textStyle(tokens, "footnote", tokens.colors.overlayForeground), fontWeight: "semibold", numberOfLines: 1 },
    }),
    swatch: () => ({ layout: { width: 8, height: 8 }, style: { cornerRadius: 4 } }),
    legend: ({ tokens }) => ({ layout: { flexDirection: "row", flexWrap: "wrap", columnGap: tokens.spacing.md, rowGap: 4 } }),
    legendItem: () => ({ layout: { flexDirection: "row", alignItems: "center", gap: 6 } }),
    legendLabel: ({ tokens }) => ({ text: textStyle(tokens, "caption1", tokens.colors.muted) }),
    value: ({ tokens }) => ({ text: { ...textStyle(tokens, "title2", tokens.colors.foreground), numberOfLines: 1 } }),
    valueLabel: ({ tokens }) => ({ text: { ...textStyle(tokens, "caption2", tokens.colors.muted), fontWeight: "medium", numberOfLines: 1 } }),
    status: ({ tokens }) => ({ text: { ...textStyle(tokens, "footnote", tokens.colors.muted), textAlign: "center" } }),
  };
}

/** Set the alpha byte of any NitroUI color format. */
export function withAlpha(color: ColorValue, alpha: number) {
  return ((processColor(color) & 0xffffff00) | alpha) >>> 0;
}

/** A color from a resolved `style` field, for parts the native host draws. */
export function colorOf(style: NativePartStyle["style"], key: "background" | "borderColor"): string | undefined {
  const value = style?.[key];
  return typeof value === "string" ? value : undefined;
}

/** Room for one tick or value label, centered on its point. */
const LABEL_WIDTH = 64;

const percent = (unit: number): LayoutLength => `${Math.round(unit * 10000) / 100}%`;

export function createCartesianParts<Variant extends string, Size extends string>(name: string) {
  const parts = createParts<CartesianPart, CartesianInstance<Variant, Size>>(name);
  const usePartInstance = (props: PartProps<CartesianPart>, part: CartesianPart) => {
    const { instance, part: resolved } = parts.usePart(props, part);
    return { instance: instance as unknown as AnyInstance, style: instance.style(resolved) };
  };

  /** The tick labels beside the plot: values, or categories for horizontal bars. */
  const YAxis = memo(function YAxis(props: PartProps<CartesianPart>) {
    const { instance, style } = usePartInstance(props, "yAxis");
    const label = instance.style("axisLabel");
    if (!instance.yAxisWidth) return null;
    const entries = instance.horizontal
      ? instance.labelIndices.map((index) => ({ key: `c${index}`, at: instance.positions[index] ?? 0, text: instance.categories[index] ?? "" }))
      : instance.ticks.map((tick) => ({ key: `t${tick.value}`, at: tick.at, text: tick.text }));
    return (
      <Semantics accessibilityHidden layout={{ height: instance.height, ...style.layout, width: instance.yAxisWidth }}>
        {entries.map((entry) => (
          <View
            key={entry.key}
            layout={{ position: "absolute", left: 0, right: 6, top: percent(entry.at), height: 16, marginTop: -8, justifyContent: "center", alignItems: "flex-end" }}
          >
            <Text {...label.text}>{entry.text}</Text>
          </View>
        ))}
      </Semantics>
    );
  });

  /** The labels under the plot: categories, or values for horizontal bars. */
  const XAxis = memo(function XAxis(props: PartProps<CartesianPart>) {
    const { instance, style } = usePartInstance(props, "xAxis");
    const label = instance.style("axisLabel");
    const last = instance.positions.length - 1;
    const entries = instance.horizontal
      ? instance.ticks.map((tick) => ({ key: `t${tick.value}`, at: tick.at, text: tick.text, edge: 0 }))
      : instance.labelIndices.map((index) => ({
          key: `c${index}`,
          at: instance.positions[index] ?? 0,
          text: instance.categories[index] ?? "",
          // Points on the edges keep their label inside the plot.
          edge: (instance.positions[index] ?? 0.5) <= 0.001 ? -1 : (instance.positions[index] ?? 0.5) >= 0.999 && index === last ? 1 : 0,
        }));
    return (
      <Semantics accessibilityHidden layout={{ ...style.layout, marginLeft: instance.yAxisWidth }}>
        {entries.map((entry) => (
          <View
            key={entry.key}
            layout={{
              position: "absolute",
              top: 0,
              bottom: 0,
              width: LABEL_WIDTH,
              // Edge labels stay inside the plot; the others center on their point.
              ...(entry.edge < 0
                ? { left: 0 }
                : entry.edge > 0
                  ? { right: 0 }
                  : { left: percent(entry.at), marginLeft: -LABEL_WIDTH / 2 }),
              alignItems: entry.edge < 0 ? "flex-start" : entry.edge > 0 ? "flex-end" : "center",
              justifyContent: "center",
            }}
          >
            <Text {...label.text}>{entry.text}</Text>
          </View>
        ))}
        <SelectionPill />
      </Semantics>
    );
  });

  /** The selected category in a dark capsule under the crosshair, over the axis labels. */
  const SelectionPill = memo(function SelectionPill() {
    const { instance } = usePartInstance({}, "xAxis");
    const index = instance.selected;
    if (index < 0 || instance.horizontal || instance.status !== "ready") return null;
    const at = instance.positions[index];
    const text = instance.categories[index];
    if (at === undefined || !text) return null;
    const { tokens } = instance.context;
    const label = instance.style("axisLabel");
    const start = at <= 0.08;
    const end = at >= 0.92;
    const place = start ? { left: 0 } : end ? { right: 0 } : { left: percent(at), marginLeft: -LABEL_WIDTH };
    return (
      <View
        layout={{
          position: "absolute",
          top: -1,
          bottom: -1,
          width: LABEL_WIDTH * 2,
          ...place,
          alignItems: start ? "flex-start" : end ? "flex-end" : "center",
          justifyContent: "center",
        }}
      >
        <View layout={{ paddingHorizontal: 8, height: 18, justifyContent: "center" }} style={{ background: tokens.colors.foreground, cornerRadius: 9 }}>
          <Text {...label.text} color={tokens.colors.background} fontWeight="semibold">
            {text}
          </Text>
        </View>
      </View>
    );
  });

  /**
   * A card that follows the selected point and flips to stay inside the plot: the category on
   * top, a hairline, then one row per series with its swatch, name and value. `tooltipVariant`
   * `glass` puts it on Liquid Glass.
   */
  const Tooltip = memo(function Tooltip({ children, ...props }: PartProps<CartesianPart> & { children?: ReactNode }) {
    const { instance, style } = usePartInstance(props, "tooltip");
    const index = instance.selected;
    if (index < 0 || instance.status !== "ready") return null;
    const at = instance.horizontal ? 0.5 : (instance.positions[index] ?? 0.5);
    const title = instance.style("tooltipTitle");
    const row = instance.style("tooltipRow");
    const value = instance.style("tooltipValue");
    const swatch = instance.style("swatch");
    const name = instance.style("legendLabel");
    const side = at <= 0.5 ? { left: percent(at), marginLeft: 12 } : { right: percent(1 - at), marginRight: 12 };
    const visible = instance.series.filter((entry) => !instance.hidden?.has(entry.key));
    const content = children ?? (
      <>
        <Text {...title.text}>{instance.categories[index] ?? ""}</Text>
        <View layout={{ height: 1, marginVertical: 2 }} style={{ background: withAlpha(instance.context.tokens.colors.separator, 0x40) }} />
        {visible.map((entry) => {
          const text = instance.valueText(instance.series.indexOf(entry), index);
          if (text === undefined) return null;
          return (
            <View key={entry.key} layout={{ ...row.layout, justifyContent: "space-between" }} style={row.style}>
              <View layout={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View layout={swatch.layout} style={{ ...swatch.style, background: entry.color }} />
                {visible.length > 1 ? <Text {...name.text}>{entry.label}</Text> : null}
              </View>
              <Text {...value.text}>{text}</Text>
            </View>
          );
        })}
      </>
    );
    if (instance.tooltipVariant === "glass") {
      return (
        <Semantics accessibilityHidden layout={{ position: "absolute", top: 0, ...side }}>
          <GlassSurface radius="md" padding="sm" layout={{ gap: 4, minWidth: 96 }}>
            {content}
          </GlassSurface>
        </Semantics>
      );
    }
    return (
      <Semantics
        accessibilityHidden
        layout={{ position: "absolute", top: 0, ...side, ...style.layout }}
        style={withBoxShadow(style.style, Application.supportsShadows)}
      >
        {content}
      </Semantics>
    );
  });

  /** The text of reference lines, at the right edge just above each line. */
  const ReferenceLabels = memo(function ReferenceLabels(props: PartProps<CartesianPart>) {
    const { instance, style } = usePartInstance(props, "valueLabel");
    const labels = instance.referenceLabels ?? [];
    if (!labels.length || instance.status !== "ready") return null;
    return (
      <Semantics accessibilityHidden layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
        {labels.map((entry) => (
          <View
            key={`${entry.at}-${entry.text}`}
            layout={{ position: "absolute", right: 4, top: percent(entry.at), marginTop: -17, height: 16, justifyContent: "center" }}
          >
            <Text {...style.text}>{entry.text}</Text>
          </View>
        ))}
      </Semantics>
    );
  });

  /**
   * The value labels on bars, drawn over the plot. They fade in once the bars have grown, so a
   * number never floats above an empty slot; with reduced motion they are there at once.
   */
  const ValueLabels = memo(function ValueLabels(props: PartProps<CartesianPart>) {
    const { instance, style } = usePartInstance(props, "valueLabel");
    const ref = useRef<NativeSemanticsView | null>(null);
    const still = instance.host.reducedMotion || !instance.host.animateEntry;
    const { reveal, enter } = instance.context.tokens.motion.duration;
    const curve = motionCurve(instance.context.tokens.motion.easing.enter);
    const ready = instance.status === "ready";
    useLayoutEffect(() => {
      const view = ref.current;
      if (!view) return;
      if (still) {
        view.opacity = 1;
        return;
      }
      view.opacity = 0;
      let animator: Animator | undefined;
      const timer = setTimeout(() => {
        animator = view.animate(enter, curve, () => {
          view.opacity = 1;
        });
        animator.startAnimation();
      }, reveal * 700);
      return () => {
        clearTimeout(timer);
        animator?.stopAnimation(true);
        view.opacity = 1;
      };
      // Once per appearance: a data change keeps the labels visible while the bars morph.
    }, [still, ready]);
    if (!ready) return null;
    return (
      <Semantics ref={ref} accessibilityHidden layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
        {instance.valueLabels.map((entry) =>
          instance.horizontal ? (
            <View
              key={entry.key}
              layout={{
                position: "absolute",
                top: percent(entry.y),
                height: 16,
                marginTop: -8,
                left: percent(entry.x),
                // Past the bar's end: right of a positive bar, left of a negative one.
                marginLeft: entry.side > 0 ? 6 : -LABEL_WIDTH - 6,
                width: LABEL_WIDTH,
                justifyContent: "center",
                alignItems: entry.side > 0 ? "flex-start" : "flex-end",
              }}
            >
              <Text {...style.text}>{entry.text}</Text>
            </View>
          ) : (
            <View
              key={entry.key}
              layout={{
                position: "absolute",
                left: percent(entry.x),
                marginLeft: -LABEL_WIDTH / 2,
                width: LABEL_WIDTH,
                top: percent(entry.y),
                // Above a positive bar's top, below a negative bar's bottom.
                marginTop: entry.side > 0 ? -18 : 2,
                height: 16,
                alignItems: "center",
              }}
            >
              <Text {...style.text}>{entry.text}</Text>
            </View>
          ),
        )}
      </Semantics>
    );
  });

  /** Loading shimmer, or the empty and error text, over the plot. */
  const Status = memo(function Status({ children, ...props }: PartProps<CartesianPart> & { children?: string }) {
    const { instance, style } = usePartInstance(props, "status");
    if (instance.status === "ready") return null;
    const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
    if (instance.status === "loading") {
      return (
        <ShimmerHost
          animating={instance.host.reducedMotion === false}
          cycleDuration={instance.context.tokens.motion.duration.shimmerCycle}
          highlightColor={withAlpha(instance.context.tokens.colors.surface, 0xaa)}
          layout={fill}
        />
      );
    }
    const text = children ?? instance.statusText;
    if (!text) return null;
    const { tokens } = instance.context;
    return (
      <View layout={{ ...fill, alignItems: "center", justifyContent: "center", padding: 16, gap: 6 }}>
        <Icon
          symbol={instance.status === "error" ? "exclamationmark.triangle" : "tray"}
          size={20}
          color={instance.status === "error" ? tokens.colors.danger : tokens.colors.muted}
        />
        <Text {...style.text}>{text}</Text>
      </View>
    );
  });

  /**
   * The plotting area: the value axis beside the native host, and overlays (tooltip, value labels,
   * status) on top of it. Children replace the default overlays.
   */
  const Plot = memo(function Plot({ children, ...props }: PartProps<CartesianPart> & { children?: ReactNode }) {
    const { instance, style } = usePartInstance(props, "plot");
    return (
      <View layout={style.layout} style={style.style}>
        <YAxis />
        <View layout={{ flex: 1, height: instance.height }}>
          <ChartHost ref={instance.hostRef} {...instance.host} layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
          {children ?? (
            <>
              <ValueLabels />
              <ReferenceLabels />
              {/* One series with its values printed needs no tooltip repeating them. */}
              {instance.valueLabels.length && instance.series.length === 1 ? null : <Tooltip />}
              <Status />
            </>
          )}
        </View>
      </View>
    );
  });

  /**
   * The series names with their colors. With `toggleSeries` each item is a button that hides or
   * shows its series: the line fades out, the axis refits to what is left, and the swatch hollows.
   */
  const Legend = memo(function Legend(props: PartProps<CartesianPart>) {
    const { instance, style } = usePartInstance(props, "legend");
    const item = instance.style("legendItem");
    const swatch = instance.style("swatch");
    const label = instance.style("legendLabel");
    const toggle = instance.toggleSeries;
    const content = (entry: ResolvedSeries) => {
      const hidden = instance.hidden?.has(entry.key) ?? false;
      return (
        <View layout={item.layout} style={{ ...item.style, opacity: hidden ? 0.45 : 1 }}>
          <View
            layout={{ ...swatch.layout, borderWidth: 1.5 }}
            style={{ ...swatch.style, background: hidden ? "transparent" : entry.color, borderColor: entry.color }}
          />
          <Text {...label.text}>{entry.label}</Text>
        </View>
      );
    };
    if (!toggle) {
      return (
        <Semantics accessibilityHidden layout={{ ...style.layout, marginLeft: instance.yAxisWidth }} style={style.style}>
          {instance.series.map((entry) => (
            <View key={entry.key}>{content(entry)}</View>
          ))}
        </Semantics>
      );
    }
    return (
      <View layout={{ ...style.layout, marginLeft: instance.yAxisWidth }} style={style.style}>
        {instance.series.map((entry) => (
          <PressableFeedback.Root
            key={entry.key}
            label={entry.label}
            hint={instance.legendHint}
            agentId={instance.agentId ? `${instance.agentId}-legend-${entry.key}` : undefined}
            feedback="opacity"
            haptic="light"
            onPress={() => toggle(entry.key)}
          >
            {content(entry)}
          </PressableFeedback.Root>
        ))}
      </View>
    );
  });

  /** The number above a chart: the selected point's value, or the latest one. */
  const Value = memo(function Value({ children, ...props }: PartProps<CartesianPart> & { children?: string }) {
    const { instance, style } = usePartInstance(props, "value");
    const text = children ?? instance.readout;
    if (!text) return null;
    return (
      <Semantics accessibilityHidden>
        <NumberTicker value={text} text={style.text ?? {}} />
      </Semantics>
    );
  });

  return { parts, Plot, XAxis, YAxis, Tooltip, Legend, Value, Status, ValueLabels, ReferenceLabels };
}

/** Palette color for series `index` unless the series brings its own. */
export function resolveSeries(series: readonly ChartSeries[], tokens: ResolvedThemeTokens): ResolvedSeries[] {
  const palette = tokens.chart.series;
  return series.map((entry, index) => ({
    key: entry.key,
    label: entry.label,
    values: entry.values,
    color: entry.color ?? palette[index % palette.length]!,
  }));
}

