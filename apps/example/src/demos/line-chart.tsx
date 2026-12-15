import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { LineChart, lineChartPrimitive, type ChartSeries } from "nitro-blocks/line-chart";
import { formatCompact, formatCurrency } from "nitro-blocks/charts";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "Website visitors over a year, as an area. Touch and slide sideways to scrub; the chart draws in from the left.",
    visitors: "Visitors",
    visitorsSummary: "Visitors rose from 1,200 to 3,400 over twelve months.",
    months: "Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec",
    composition: "Composition",
    compositionBody: "Two series, a labeled target, a shaded normal range and a marker. Tap a legend item to hide its line; the axis refits.",
    target: "Target",
    legendHint: "Shows or hides the series",
    largeTitle: "Large data",
    largeBody: "50,000 points live in the native core and are reduced to the screen. Scrub: the crosshair snaps to every sample.",
    smooth: "Smooth (LTTB)",
    extremes: "Extremes (min/max)",
    requests: "Requests",
    loadLarge: "Load 50,000 points",
    glass: "Liquid Glass",
    glassBody: "The scrub tooltip on Liquid Glass, with compact currency values.",
    revenue: "Revenue",
    costs: "Costs",
    finances: "Revenue and costs",
    curveTitle: "Curves and morph",
    curveBody: "Change the data or the curve: the line morphs from what is on screen.",
    monotone: "Smooth",
    linear: "Linear",
    step: "Step",
    shuffle: "New data",
    states: "States",
    statesBody: "Loading, empty and error, each with its own text.",
    ready: "Data",
    loading: "Loading",
    empty: "Empty",
    error: "Error",
    emptyText: "No visits in this period yet.",
    errorText: "Couldn’t load visits. Pull to retry.",
    loadingText: "Loading visits",
    controlled: "Controlled",
    controlledBody: "The screen owns the selected point; the buttons move it through the controller.",
    nothing: "Nothing selected",
    selected: "{month}: {value}",
    last: "Select last",
    clear: "Clear",
    readout: "Last event: {source}, {reason}",
    none: "No event yet",
  },
});

const visitors = [1200, 1350, 1280, 1600, 1720, 1650, 2100, 2350, 2280, 2700, 3050, 3400];
const revenue = [42, 48, 45, 53, 58, 61, 59, 66, 72, 70, 78, 84];
const costs = [38, 39, 41, 40, 44, 46, 47, 47, 50, 53, 52, 55];

function wave(seed: number) {
  return Array.from({ length: 12 }, (_, index) => Math.round(50 + 30 * Math.sin(index / 1.7 + seed) + 12 * Math.cos(index * 1.3 + seed * 2)));
}

/** A deterministic noisy walk with spikes, for the large data example. */
function traffic(count: number) {
  let state = 17;
  let value = 1200;
  const out = new Float64Array(count);
  for (let index = 0; index < count; index++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    value += (state / 4294967296 - 0.5) * 60 + Math.sin(index / 900) * 4;
    out[index] = Math.max(0, value + (state % 997 === 0 ? 900 : 0));
  }
  return out;
}

const compact = (value: number) => formatCompact(value, { locale: "en-US" });
const dollars = (value: number) => formatCurrency(value * 1000, "USD", { locale: "en-US", compact: true });

const thousands = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value)));
const euros = (value: number) => `€${Math.round(value)}k`;

export default function LineChartDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const months = useMemo(() => copy.months.split(","), [copy.months]);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  const heroSeries = useMemo<ChartSeries[]>(() => [{ key: "visitors", label: copy.visitors, values: visitors }], [copy.visitors]);
  const financeSeries = useMemo<ChartSeries[]>(
    () => [
      { key: "revenue", label: copy.revenue, values: revenue },
      { key: "costs", label: copy.costs, values: costs },
    ],
    [copy.revenue, copy.costs],
  );

  const [reduction, setReduction] = useState<"lttb" | "minmax">("lttb");
  // Built on request: 50,000 values and labels are too much work for every visit to the page.
  const [showLarge, setShowLarge] = useState(false);
  const large = useMemo(() => {
    if (!showLarge) return undefined;
    const values = traffic(50_000);
    return {
      categories: Array.from({ length: values.length }, (_, index) => `${String(Math.floor(index / 60) % 24).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}`),
      series: [{ key: "requests", label: copy.requests, values: values as unknown as number[] }],
    };
  }, [copy.requests, showLarge]);

  const [seed, setSeed] = useState(0);
  const [curve, setCurve] = useState<"monotone" | "linear" | "step">("monotone");
  const morphSeries = useMemo<ChartSeries[]>(() => [{ key: "wave", label: copy.visitors, values: wave(seed) }], [seed, copy.visitors]);

  const [status, setStatus] = useState<"ready" | "loading" | "empty" | "error">("loading");
  const statusText = status === "empty" ? copy.emptyText : status === "error" ? copy.errorText : status === "loading" ? copy.loadingText : undefined;

  const [selected, setSelected] = useState<number | null>(null);
  const [event, setEvent] = useState<string>(copy.none);
  const [api] = useState(() => lineChartPrimitive.createApi());

  return (
    <DemoPage>
      <DemoSection title={copy.example} description={copy.exampleBody}>
        <LineChart.Root
          label={copy.visitors}
          summary={copy.visitorsSummary}
          categories={months}
          series={heroSeries}
          variant="area"
          endDot
          formatValue={thousands}
          agentId="line-hero"
        >
          <LineChart.Value />
          <LineChart.Plot />
          <LineChart.XAxis />
        </LineChart.Root>
      </DemoSection>

      <DemoSection featured title={copy.composition} description={copy.compositionBody}>
        <LineChart.Root
          label={copy.finances}
          categories={months}
          series={financeSeries}
          height={launch.present ? 248 : undefined}
          references={[{ value: 60, label: copy.target }]}
          bands={[{ from: 40, to: 50 }]}
          markers={[{ index: 8, series: "revenue" }]}
          formatValue={euros}
          legendHint={launch.present ? undefined : copy.legendHint}
        />
      </DemoSection>

      <DemoSection title={copy.largeTitle} description={copy.largeBody}>
        <SegmentedControl.Root
          label={copy.largeTitle}
          value={reduction}
          onValueChange={(value) => setReduction(value as typeof reduction)}
          options={[
            { value: "lttb", label: copy.smooth },
            { value: "minmax", label: copy.extremes },
          ]}
        />
        {large ? (
          <LineChart.Root
            label={copy.requests}
            categories={large.categories}
            series={large.series}
            variant="area"
            reduction={reduction}
            formatValue={compact}
            agentId="line-large"
          >
            <LineChart.Value />
            <LineChart.Plot />
            <LineChart.XAxis />
          </LineChart.Root>
        ) : (
          <Button.Root label={copy.loadLarge} variant="secondary" size="sm" onPress={() => setShowLarge(true)} />
        )}
      </DemoSection>

      <DemoSection title={copy.curveTitle} description={copy.curveBody}>
        <SegmentedControl.Root
          label={copy.curveTitle}
          value={curve}
          onValueChange={(value) => setCurve(value as typeof curve)}
          options={[
            { value: "monotone", label: copy.monotone },
            { value: "linear", label: copy.linear },
            { value: "step", label: copy.step },
          ]}
        />
        <LineChart.Root label={copy.visitors} categories={months} series={morphSeries} curve={curve} variant="area" size="sm" />
        <Button.Root label={copy.shuffle} variant="secondary" size="sm" onPress={() => setSeed((value) => value + 1.3)} />
      </DemoSection>

      <DemoSection title={copy.states} description={copy.statesBody}>
        <SegmentedControl.Root
          label={copy.states}
          value={status}
          onValueChange={(value) => setStatus(value as typeof status)}
          options={[
            { value: "ready", label: copy.ready },
            { value: "loading", label: copy.loading },
            { value: "empty", label: copy.empty },
            { value: "error", label: copy.error },
          ]}
        />
        <LineChart.Root
          label={copy.visitors}
          categories={status === "ready" ? months : []}
          series={status === "ready" ? heroSeries : []}
          status={status}
          statusText={statusText}
          variant="area"
          size="sm"
          formatValue={thousands}
        />
      </DemoSection>

      <DemoSection title={copy.glass} description={copy.glassBody} backdrop>
        <LineChart.Root
          label={copy.finances}
          categories={months}
          series={financeSeries}
          variant="area"
          tooltipVariant="glass"
          formatValue={dollars}
          size="sm"
        />
      </DemoSection>

      <DemoSection title={copy.controlled} description={copy.controlledBody}>
        <Text {...muted}>
          {selected === null ? copy.nothing : format(copy.selected, { month: months[selected] ?? "", value: euros(revenue[selected] ?? 0) })}
        </Text>
        <LineChart.Root
          label={copy.revenue}
          categories={months}
          series={financeSeries.slice(0, 1)}
          selectedIndex={selected}
          onSelectionChange={(index, details) => {
            setSelected(index);
            setEvent(format(copy.readout, { source: details.source, reason: details.reason }));
          }}
          formatValue={euros}
          size="sm"
          api={api}
          agentId="line-controlled"
        />
        <View>
          <Text {...muted}>{event}</Text>
        </View>
        <DemoRow>
          <Button.Root label={copy.last} size="sm" variant="secondary" onPress={() => {
              api.current?.selectPoint(11);
            }} />
          <Button.Root label={copy.clear} size="sm" variant="secondary" onPress={() => {
              api.current?.clearSelection();
            }} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
