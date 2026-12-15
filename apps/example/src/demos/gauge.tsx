import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Gauge, gaugePrimitive } from "nitro-blocks/gauge";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "Storage used and a finished task, each drawn as a native arc.",
    storage: "Storage",
    done: "Done",
    sizesTitle: "Sizes",
    battery: "Battery",
    variantsTitle: "Variants",
    variantsBody: "Accent, success, warning and danger intents.",
    sync: "Sync",
    warn: "Space",
    failed: "Failed",
    controlledTitle: "Controlled",
    controlledBody: "The screen owns the value.",
    quarter: "25",
    half: "50",
    high: "80",
    readout: "{value}%",
    controllerTitle: "Controller",
    read: "Read state",
    stateReadout: "{percent} percent",
    missing: "No controller",
  },
});

export default function GaugeDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState(64);
  const [api] = useState(() => gaugePrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        <DemoRow>
          <Gauge.Root label={copy.storage} value={64} size="lg" />
          <Gauge.Root label={copy.done} value={100} size="md" intent="success" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.variantsTitle} description={copy.variantsBody}>
        <DemoRow>
          <Gauge.Root label={copy.sync} value={45} intent="accent" />
          <Gauge.Root label={copy.done} value={80} intent="success" />
          <Gauge.Root label={copy.warn} value={90} intent="warning" />
          <Gauge.Root label={copy.failed} value={20} intent="danger" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizesTitle}>
        <DemoRow>
          <Gauge.Root label={copy.battery} value={40} size="sm" />
          <Gauge.Root label={copy.battery} value={55} size="md" />
          <Gauge.Root label={copy.battery} value={70} size="lg" />
        </DemoRow>
      </DemoSection>

      <DemoSection featured title={copy.controlledTitle} description={copy.controlledBody}>
        {launch.present ? (
          <View layout={{ height: 236, alignItems: "center", justifyContent: "center" }}>
            <View style={{ scale: 1.65 }}>
              <Gauge.Root label={copy.storage} value={value} size="lg" api={api} />
            </View>
          </View>
        ) : (
          <>
            <Gauge.Root label={copy.storage} value={value} size="lg" api={api} />
            <Text {...muted}>{format(copy.readout, { value })}</Text>
          </>
        )}
        <DemoRow>
          <Button.Root label={copy.quarter} size="sm" variant="secondary" onPress={() => setValue(25)} />
          <Button.Root label={copy.half} size="sm" variant="secondary" onPress={() => setValue(50)} />
          <Button.Root label={copy.high} size="sm" variant="secondary" onPress={() => setValue(80)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controllerTitle}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? format(copy.stateReadout, { percent: state.percent }) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
