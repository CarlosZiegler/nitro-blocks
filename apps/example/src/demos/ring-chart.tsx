import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { RingChart, ringChartPrimitive, type RingSlice } from "nitro-blocks/ring-chart";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "A monthly budget by category. Segments sweep open; tap a segment or a legend row.",
    budget: "Budget by category",
    budgetSummary: "Housing takes the largest share of the budget.",
    total: "Total",
    housing: "Housing",
    food: "Food",
    transport: "Transport",
    leisure: "Leisure",
    savings: "Savings",
    variants: "Variants",
    variantsBody: "A half ring for a savings goal, with the rest of the track left empty.",
    goal: "Savings goal",
    saved: "Saved",
    sizes: "Sizes",
    storage: "Storage",
    controller: "Controller",
    controllerBody: "The app selects and clears a segment through the same controller as touch.",
    pick: "Select food",
    clear: "Clear",
    shuffle: "New data",
    selected: "Selected: {name}",
    none: "Nothing selected",
  },
});

const euros = (value: number) => `€${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const presentationStyles = {
  legend: () => ({ layout: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" } } as const),
  legendItem: () => ({ layout: { width: 136, minHeight: 28 } }),
};

export default function RingChartDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [seed, setSeed] = useState(0);
  const data = useMemo<RingSlice[]>(() => {
    const wobble = (base: number, index: number) => Math.round(base * (1 + 0.3 * Math.sin(seed + index * 1.9)));
    return [
      { key: "housing", label: copy.housing, value: wobble(1450, 0) },
      { key: "food", label: copy.food, value: wobble(620, 1) },
      { key: "transport", label: copy.transport, value: wobble(310, 2) },
      { key: "leisure", label: copy.leisure, value: wobble(280, 3) },
      { key: "savings", label: copy.savings, value: wobble(500, 4) },
    ];
  }, [seed, copy]);
  const [api] = useState(() => ringChartPrimitive.createApi());
  const [selected, setSelected] = useState<number | null>(null);

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <RingChart.Root
          label={copy.budget}
          summary={copy.budgetSummary}
          data={data}
          totalLabel={copy.total}
          formatValue={euros}
          size="lg"
          styles={launch.present ? presentationStyles : undefined}
          agentId="ring-hero"
        />
        <Button.Root label={copy.shuffle} size="sm" variant="secondary" onPress={() => setSeed((value) => value + 1.3)} />
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <RingChart.Root
          label={copy.goal}
          data={[{ key: "saved", label: copy.saved, value: 6400 + seed * 300, color: tokens.chart.positive }]}
          total={10000}
          variant="half"
          totalLabel={copy.saved}
          formatValue={euros}
          interaction="none"
        >
          <RingChart.Ring />
        </RingChart.Root>
      </DemoSection>

      <DemoSection title={copy.sizes}>
        <DemoRow>
          <RingChart.Root label={copy.storage} data={data.slice(0, 3)} size="sm" formatValue={euros} interaction="none">
            <RingChart.Ring />
          </RingChart.Root>
          <RingChart.Root label={copy.storage} data={data.slice(0, 3)} size="md" formatValue={euros} interaction="none">
            <RingChart.Ring />
          </RingChart.Root>
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {selected === null ? copy.none : format(copy.selected, { name: data[selected]?.label ?? "" })}
        </Text>
        <RingChart.Root
          label={copy.budget}
          data={data}
          totalLabel={copy.total}
          formatValue={euros}
          size="sm"
          api={api}
          onSelectionChange={setSelected}
          agentId="ring-controlled"
        />
        <DemoRow>
          <Button.Root
            label={copy.pick}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.selectSegment(1);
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
