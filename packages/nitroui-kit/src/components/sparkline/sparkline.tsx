import { useLayoutEffect, useMemo, useRef } from "react";
import type { SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { finite, formatChartNumber, type ChartValue, type Curve } from "../../charts";
import { ChartHost } from "../../native/chart/chart-view";
import { usePartStyles, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { colorOf } from "../../charts/ui/cartesian";
import {
  buildSparklineModel,
  resolveSparklineTone,
  sparklinePrimitive,
  sparklineRange,
  sparklineSize,
  type SparklineActions,
  type SparklineSize,
  type SparklineState,
  type SparklineTone,
  type SparklineVariant,
} from "./primitive";

export type SparklinePart = (typeof sparklinePrimitive.parts)[number];
type SparklineStyles = PartStyles<SparklinePart, SparklineVariant, SparklineSize, SparklineState>;

export type SparklineProps = Pick<SharedViewProps, "layout"> & {
  /** Accessible name, localized. Required. */
  label: string;
  values: readonly ChartValue[];
  /** Localized spoken text, such as "Up 12 percent this week". Defaults to the first and last value. */
  summary?: string;
  variant?: SparklineVariant;
  size?: SparklineSize;
  /** Width and height in points, instead of `size`. */
  width?: number;
  height?: number;
  /** Color by meaning: the accent, gain, loss, or `auto` from the first and last value. */
  tone?: SparklineTone;
  /** A color instead of the tone. */
  color?: string;
  curve?: Curve;
  /** A dot on the last value of a line. */
  endDot?: boolean;
  /** Spoken label per value; with it VoiceOver and TalkBack can step through the values. */
  formatPoint?: (index: number) => string;
  animating?: boolean;
  styles?: SparklineStyles;
  api?: Controller<SparklineActions>;
  agentId?: string;
};

const defaults: SparklineStyles = {
  root: () => ({}),
  plot: ({ tokens, state }) => ({
    style: {
      borderColor:
        state.tone === "positive" ? tokens.chart.positive : state.tone === "negative" ? tokens.chart.negative : tokens.chart.series[0],
    },
  }),
};
let revisions = 0;

/** A word-sized chart for list rows and KPI cards. Read-only; the native host draws it. */
function Root({
  label,
  values,
  summary,
  variant = "line",
  size = "md",
  width,
  height,
  tone = "accent",
  color,
  curve = "monotone",
  endDot,
  formatPoint,
  animating = true,
  styles,
  layout,
  api,
  agentId,
}: SparklineProps) {
  const { tokens, reducedMotion } = useTheme();
  const resolvedTone = resolveSparklineTone(tone, values);
  const model = useMemo(() => buildSparklineModel(values, variant, curve), [values, variant, curve]);
  const state = { tone: resolvedTone, count: model.count };
  const styled = usePartStyles(tokens, variant, size, state, defaults, styles, "sparkline");
  const plot = styled.style("plot");
  const ink = color ?? colorOf(plot.style, "borderColor") ?? tokens.chart.series[0];
  const range = useMemo(() => sparklineRange(values), [values]);
  const spoken = summary ?? range.text;
  const pointLabels = useMemo(
    () => (formatPoint ? Array.from({ length: model.count }, (_, index) => formatPoint(index)) : []),
    [formatPoint, model.count],
  );
  const numbers = useMemo(() => values.map((value) => (finite(value) ? value : Number.NaN)), [values]);
  const revision = useMemo(() => ++revisions, [model, ink, variant, endDot]);

  const latest = useRef({ state, range });
  useLayoutEffect(() => {
    latest.current = { state, range };
  });
  const controller = useMemo<SparklineActions>(
    () => ({ getState: () => ({ ...latest.current.state, first: latest.current.range.first, last: latest.current.range.last }) }),
    [],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  useAgentControl(agentId, {
    component: "Sparkline",
    role: "image",
    name: label,
    value: range.last,
    text: spoken || (range.last === null ? "" : formatChartNumber(range.last)),
    actions: {},
  });

  const box = sparklineSize(size);
  const root = styled.style("root");
  const showDot = endDot ?? variant !== "bar";
  return (
    <ChartHost
      mark={variant === "bar" ? "bar" : "line"}
      revision={revision}
      paths={model.paths}
      pathOffsets={model.pathOffsets}
      areaFill={variant === "area" ? 1 : 0}
      areaOpacity={0.3}
      baseline={1}
      strokeWidth={size === "sm" ? 1.5 : 2}
      seriesDashes={[]}
      pointX={model.pointX}
      pointY={model.pointY}
      markers={[]}
      endDot={showDot}
      pulse={false}
      shift={0}
      shiftDuration={0}
      bars={model.bars}
      orientation="vertical"
      barRadius={size === "lg" ? 2.5 : 1.5}
      slots={model.slots}
      segments={[]}
      ringThickness={0}
      ringGap={0}
      ringSweep={1}
      gridY={[]}
      gridX={[]}
      references={[]}
      bands={[]}
      seriesColors={[ink]}
      haloColor={tokens.colors.surface}
      selectedIndex={-1}
      selectionRevision={0}
      interaction="none"
      dimOpacity={1}
      animateEntry={animating}
      revealDuration={tokens.motion.duration.reveal * 0.8}
      changeDuration={tokens.motion.spring.smooth.duration}
      stagger={tokens.motion.duration.stagger / 2}
      reducedMotion={reducedMotion || !animating}
      label={label}
      summary={spoken}
      pointLabels={pointLabels}
      seriesNames={[label]}
      categoryLabels={[]}
      values={numbers}
      valueMin={model.axis.min}
      valueMax={model.axis.max}
      layout={{ width: width ?? box.width, height: height ?? box.height, ...root.layout, ...plot.layout, ...layout }}
      style={root.style}
    />
  );
}

export const Sparkline = { Root };
