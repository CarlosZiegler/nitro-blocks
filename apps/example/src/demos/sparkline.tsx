import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Sparkline } from "nitro-blocks/sparkline";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "Revenue and churn KPI cards, each with a sparkline next to the number it explains.",
    revenue: "Revenue",
    revenueValue: "€84.2k",
    revenueSummary: "Revenue up 18 percent in 12 weeks",
    churn: "Churn",
    churnValue: "2.4%",
    churnSummary: "Churn down from 3.1 to 2.4 percent",
    variants: "Variants",
    variantsBody: "Line, area and bar.",
    line: "Line",
    area: "Area",
    bar: "Bar",
    composition: "Composition",
    compositionBody: "In stock list rows. Tone `auto` turns green or red from the first and last value.",
    apple: "AAPL",
    tesla: "TSLA",
    nvidia: "NVDA",
    sizes: "Sizes",
    small: "Small",
    medium: "Medium",
    large: "Large",
    shuffle: "New data",
  },
});

const weeks = [42, 44, 43, 48, 51, 49, 55, 58, 57, 62, 66, 71];
const churn = [3.1, 3.0, 3.2, 2.9, 2.8, 2.9, 2.7, 2.6, 2.6, 2.5, 2.4, 2.4];
const tickers = {
  apple: [180, 182, 181, 185, 188, 186, 191, 194],
  tesla: [250, 246, 248, 239, 241, 233, 229, 224],
  nvidia: [120, 118, 124, 129, 127, 135, 141, 139],
};

export default function SparklineDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [seed, setSeed] = useState(0);
  const values = weeks.map((value, index) => Math.round(value + 8 * Math.sin(seed + index * 0.9)));
  const card = { padding: tokens.spacing.lg, gap: tokens.spacing.sm, flex: 1 } as const;
  const surface = { background: tokens.colors.surface, cornerRadius: tokens.radius.card } as const;
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <View layout={{ flexDirection: "row", gap: tokens.spacing.md }}>
          <View layout={card} style={surface}>
            <Text {...muted}>{copy.revenue}</Text>
            <Text {...textStyle(tokens, "title2")}>{copy.revenueValue}</Text>
            <Sparkline.Root label={copy.revenue} summary={copy.revenueSummary} values={values} variant="area" tone="auto" layout={{ width: "100%" }} height={launch.present ? 88 : 36} />
          </View>
          <View layout={card} style={surface}>
            <Text {...muted}>{copy.churn}</Text>
            <Text {...textStyle(tokens, "title2")}>{copy.churnValue}</Text>
            <Sparkline.Root label={copy.churn} summary={copy.churnSummary} values={churn} variant="bar" tone="negative" layout={{ width: "100%" }} height={launch.present ? 88 : 36} />
          </View>
        </View>
        <Button.Root label={copy.shuffle} size="sm" variant="secondary" onPress={() => setSeed((value) => value + 1.1)} />
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <DemoRow>
          <Sparkline.Root label={copy.line} values={values} variant="line" size="lg" />
          <Sparkline.Root label={copy.area} values={values} variant="area" size="lg" />
          <Sparkline.Root label={copy.bar} values={values} variant="bar" size="lg" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizes}>
        <DemoRow>
          <Sparkline.Root label={copy.small} values={values} size="sm" />
          <Sparkline.Root label={copy.medium} values={values} size="md" />
          <Sparkline.Root label={copy.large} values={values} size="lg" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.composition} description={copy.compositionBody}>
        {(["apple", "tesla", "nvidia"] as const).map((key) => (
          <View
            key={key}
            layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 14 }}
            style={surface}
          >
            <Text {...textStyle(tokens, "headline")}>{copy[key]}</Text>
            <Sparkline.Root label={copy[key]} values={tickers[key]} tone="auto" />
            <Text {...textStyle(tokens, "subheadline")}>{String(tickers[key].at(-1))}</Text>
          </View>
        ))}
      </DemoSection>
    </DemoPage>
  );
}
