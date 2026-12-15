import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Progress, progressPrimitive } from "nitro-blocks/progress";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "A library sync: a bar while it runs, a finished backup, and spinners for work of unknown length.",
    sync: "Syncing library",
    backup: "Backup",
    checking: "Checking status",
    saving: "Saving",
    sizesTitle: "Sizes",
    sizesBody: "Small, medium and large, for the bar and the spinner.",
    sm: "Small",
    md: "Medium",
    lg: "Large",
    variantsTitle: "Variants",
    variantsBody: "Warning and danger intents. The bar and spinner variants are in the Example.",
    warning: "Storage almost full",
    danger: "Upload failed",
    controlledTitle: "Controlled",
    controlledBody: "The screen owns the value.",
    quarter: "25%",
    half: "50%",
    full: "100%",
    readout: "{percent}%",
    controllerTitle: "Controller",
    read: "Read state",
    stateReadout: "{percent}% · {intent}",
    missing: "No controller",
  },
});

export default function ProgressDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState(64);
  const [api] = useState(() => progressPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        <Progress.Root label={copy.sync} value={64} intent="accent" />
        <Progress.Root label={copy.backup} value={100} intent="success" size="sm" />
        <DemoRow>
          <Progress.Root label={copy.checking} variant="spinner" />
          <Progress.Root label={copy.saving} variant="spinner" size="sm" intent="warning" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.variantsTitle} description={copy.variantsBody}>
        <Progress.Root label={copy.warning} value={88} intent="warning" />
        <Progress.Root label={copy.danger} value={30} intent="danger" />
      </DemoSection>

      <DemoSection title={copy.sizesTitle} description={copy.sizesBody}>
        <Progress.Root label={copy.sm} value={40} size="sm" />
        <Progress.Root label={copy.md} value={55} size="md" />
        <Progress.Root label={copy.lg} value={70} size="lg" />
        <DemoRow>
          <Progress.Root label={copy.sm} variant="spinner" size="sm" />
          <Progress.Root label={copy.md} variant="spinner" size="md" />
          <Progress.Root label={copy.lg} variant="spinner" size="lg" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controlledTitle} description={copy.controlledBody}>
        <Progress.Root label={copy.sync} value={value} api={api} />
        <Text {...muted}>{format(copy.readout, { percent: value })}</Text>
        <DemoRow>
          <Button.Root label={copy.quarter} size="sm" variant="secondary" onPress={() => setValue(25)} />
          <Button.Root label={copy.half} size="sm" variant="secondary" onPress={() => setValue(50)} />
          <Button.Root label={copy.full} size="sm" variant="secondary" onPress={() => setValue(100)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controllerTitle}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(
              state
                ? format(copy.stateReadout, { percent: state.percent, intent: state.intent })
                : copy.missing,
            );
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
