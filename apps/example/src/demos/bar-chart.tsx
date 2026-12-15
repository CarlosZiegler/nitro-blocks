import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { BarChart, barChartPrimitive, type ChartSeries } from "nitro-blocks/bar-chart";
import { Button } from "nitro-blocks/button";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "Steps this week. Bars grow in turn; tap or drag across to select a day.",
    steps: "Steps",
    stepsSummary: "Steps this week, highest on Saturday.",
    days: "Mon,Tue,Wed,Thu,Fri,Sat,Sun",
    variants: "Variants",
    variantsBody: "Grouped or stacked bars, here sales by channel per quarter.",
    layoutLabel: "Grouped and stacked",
    grouped: "Grouped",
    stacked: "Stacked",
    quarters: "Q1,Q2,Q3,Q4",
    online: "Online",
    stores: "Stores",
    partners: "Partners",
    sales: "Sales by channel",
    horizontalTitle: "Horizontal",
    horizontalBody: "Long category names read better in rows.",
    languages: "Most used languages",
    langNames: "TypeScript,Swift,Kotlin,Rust,Go",
    usage: "Share",
    states: "States",
    statesBody: "Loading, empty and error, each with its own text.",
    ready: "Data",
    loading: "Loading",
    empty: "Empty",
    error: "Error",
    emptyText: "No activity recorded.",
    errorText: "Couldn’t load activity.",
    loadingText: "Loading activity",
    controller: "Controller",
    controllerBody: "The app selects and clears a bar through the same controller as touch.",
    pick: "Select Friday",
    clear: "Clear",
    shuffle: "New data",
    selected: "Selected: {day}",
    none: "Nothing selected",
  },
});

const steps = [6200, 8400, 7100, 9600, 8800, 12400, 5300];
const online = [32, 41, 38, 52];
const stores = [24, 22, 27, 30];
const partners = [8, 12, 15, 14];
const shares = [38, 24, 17, 12, 9];

const compact = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value)));
const millions = (value: number) => `${Math.round(value)}M`;
const percent = (value: number) => `${Math.round(value)}%`;

export default function BarChartDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const days = useMemo(() => copy.days.split(","), [copy.days]);
  const quarters = useMemo(() => copy.quarters.split(","), [copy.quarters]);
  const languages = useMemo(() => copy.langNames.split(","), [copy.langNames]);
  const [seed, setSeed] = useState(0);
  const stepSeries = useMemo<ChartSeries[]>(
    () => [{ key: "steps", label: copy.steps, values: steps.map((value, index) => Math.round(value * (1 + 0.35 * Math.sin(seed + index)))) }],
    [copy.steps, seed],
  );
  const channelSeries = useMemo<ChartSeries[]>(
    () => [
      { key: "online", label: copy.online, values: online },
      { key: "stores", label: copy.stores, values: stores },
      { key: "partners", label: copy.partners, values: partners },
    ],
    [copy.online, copy.stores, copy.partners],
  );
  const shareSeries = useMemo<ChartSeries[]>(() => [{ key: "share", label: copy.usage, values: shares }], [copy.usage]);
  const [layout, setLayout] = useState<"grouped" | "stacked">("grouped");
  const [status, setStatus] = useState<"ready" | "loading" | "empty" | "error">("loading");
  const statusText = status === "empty" ? copy.emptyText : status === "error" ? copy.errorText : status === "loading" ? copy.loadingText : undefined;
  const [api] = useState(() => barChartPrimitive.createApi());
  const [selected, setSelected] = useState<number | null>(null);

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <BarChart.Root
          label={copy.steps}
          summary={copy.stepsSummary}
          categories={days}
          series={stepSeries}
          formatValue={compact}
          showValues
          height={launch.present ? 248 : undefined}
          radius={8}
          agentId="bar-hero"
        />
        <Button.Root label={copy.shuffle} size="sm" variant="secondary" onPress={() => setSeed((value) => value + 1.7)} />
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <SegmentedControl.Root
          label={copy.layoutLabel}
          value={layout}
          onValueChange={(value) => setLayout(value as typeof layout)}
          options={[
            { value: "grouped", label: copy.grouped },
            { value: "stacked", label: copy.stacked },
          ]}
        />
        <BarChart.Root label={copy.sales} categories={quarters} series={channelSeries} variant={layout} formatValue={millions} showValues={layout === "stacked"} />
      </DemoSection>

      <DemoSection title={copy.horizontalTitle} description={copy.horizontalBody}>
        <BarChart.Root
          label={copy.languages}
          categories={languages}
          series={shareSeries}
          orientation="horizontal"
          formatValue={percent}
          showValues
          showGrid={false}
          roundBase
          radius={10}
          height={190}
        />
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
        <BarChart.Root
          label={copy.steps}
          categories={status === "ready" ? days : []}
          series={status === "ready" ? stepSeries : []}
          status={status}
          statusText={statusText}
          size="sm"
          formatValue={compact}
        />
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{selected === null ? copy.none : format(copy.selected, { day: days[selected] ?? "" })}</Text>
        <BarChart.Root
          label={copy.steps}
          categories={days}
          series={stepSeries}
          size="sm"
          formatValue={compact}
          api={api}
          onSelectionChange={setSelected}
          agentId="bar-controlled"
        />
        <DemoRow>
          <Button.Root
            label={copy.pick}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.selectBar(4);
            }}
          />
          <Button.Root
            label={copy.clear}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.clearSelection();
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
