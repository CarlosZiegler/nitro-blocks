import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { RadioGroup, radioGroupPrimitive } from "nitro-blocks/radio-group";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "How often a project sends email, one choice of three.",
    delivery: "Delivery cadence",
    deliveryHint: "Digest emails bundle all project activity.",
    instant: "Instant alerts",
    daily: "Daily digest",
    weekly: "Weekly summary (unavailable)",
    variants: "Variants",
    variantsDescription: "Inline lays the options in one row for short labels.",
    alignment: "Alignment",
    left: "Left",
    center: "Center",
    right: "Right",
    sizesTitle: "Sizes",
    smallGroup: "Small",
    largeGroup: "Large",
    monthly: "Monthly",
    yearly: "Yearly",
    statesTitle: "States",
    statesDescription: "A disabled group keeps its selection visible.",
    lockedGroup: "Workspace region",
    usEast: "US East",
    euWest: "EU West",
    controlledTitle: "Controlled",
    planLabel: "Release channel",
    stable: "Stable",
    beta: "Beta",
    nightly: "Nightly",
    readout: "Selected channel: {value}",
    controllerTitle: "Controller",
    themeLabel: "Export format",
    json: "JSON",
    csv: "CSV",
    pdf: "PDF",
    selectCsv: "Select CSV",
    selectPdf: "Select PDF",
  },
});

export default function RadioGroupDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [channel, setChannel] = useState("stable");
  const api = useMemo(() => radioGroupPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <RadioGroup.Root label={s.delivery} defaultValue="daily">
          <RadioGroup.Label />
          <RadioGroup.Item value="instant" label={s.instant} />
          <RadioGroup.Item value="daily" label={s.daily} />
          <RadioGroup.Item value="weekly" label={s.weekly} disabled />
          <RadioGroup.Hint>{s.deliveryHint}</RadioGroup.Hint>
        </RadioGroup.Root>
      </DemoSection>

      <DemoSection title={s.variants} description={s.variantsDescription}>

        <RadioGroup.Root label={s.alignment} variant="inline" defaultValue="center">
          <RadioGroup.Label />
          <RadioGroup.Item value="left" label={s.left} />
          <RadioGroup.Item value="center" label={s.center} />
          <RadioGroup.Item value="right" label={s.right} />
        </RadioGroup.Root>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.md }}>
          <RadioGroup.Root label={s.smallGroup} size="sm" variant="inline" defaultValue="a">
            <RadioGroup.Label />
            <RadioGroup.Item value="a" label={s.monthly} />
            <RadioGroup.Item value="b" label={s.yearly} />
          </RadioGroup.Root>
          <RadioGroup.Root label={s.largeGroup} size="lg" variant="inline" defaultValue="a">
            <RadioGroup.Label />
            <RadioGroup.Item value="a" label={s.monthly} />
            <RadioGroup.Item value="b" label={s.yearly} />
          </RadioGroup.Root>
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <RadioGroup.Root label={s.lockedGroup} defaultValue="us" disabled>
          <RadioGroup.Label />
          <RadioGroup.Item value="us" label={s.usEast} />
          <RadioGroup.Item value="eu" label={s.euWest} />
        </RadioGroup.Root>
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <RadioGroup.Root label={s.planLabel} value={channel} onValueChange={setChannel}>
          <RadioGroup.Label />
          <RadioGroup.Item value="stable" label={s.stable} />
          <RadioGroup.Item value="beta" label={s.beta} />
          <RadioGroup.Item value="nightly" label={s.nightly} />
        </RadioGroup.Root>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.readout, { value: channel })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <RadioGroup.Root label={s.themeLabel} defaultValue="json" variant="inline" api={api}>
          <RadioGroup.Label />
          <RadioGroup.Item value="json" label={s.json} />
          <RadioGroup.Item value="csv" label={s.csv} />
          <RadioGroup.Item value="pdf" label={s.pdf} />
        </RadioGroup.Root>
        <DemoRow>
          <Button.Root
            label={s.selectCsv}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.select("csv", "api");
            }}
          />
          <Button.Root
            label={s.selectPdf}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.select("pdf", "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
