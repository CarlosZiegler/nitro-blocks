import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Gooey, gooeyPrimitive } from "nitro-blocks/gooey";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "An onboarding step indicator. The selected segment stretches toward the next one and melts into it.",
    steps: "Onboarding step",
    step: "Step {index} of {count}",
    previous: "Previous",
    next: "Next",
    sizes: "Sizes",
    variants: "Variants",
    variantsBody: "The loader variant, in the default and spectrum tones.",
    loading: "Loading",
    controller: "Controller",
    controllerBody: "The app reads the indicator's position through its controller.",
    read: "Read state",
    readout: "{index} of {count}",
    missing: "No controller",
  },
});

const COUNT = 5;
const presentationStyle = { root: () => ({ style: { scale: 2.4 } }) };

export default function GooeyDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [index, setIndex] = useState(1);
  const [api] = useState(() => gooeyPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);
  const spoken = format(copy.step, { index: index + 1, count: COUNT });

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <DemoRow>
          <Gooey.Root
            label={copy.steps}
            count={COUNT}
            index={index}
            valueText={spoken}
            size="lg"
            api={api}
            layout={launch.present ? { height: 60 } : undefined}
            styles={launch.present ? presentationStyle : undefined}
          />
        </DemoRow>
        {launch.present ? (
          <Text {...textStyle(tokens, "title2")} textAlign="center">{spoken}</Text>
        ) : null}
        <DemoRow>
          <Button.Root label={copy.previous} size="sm" variant="secondary" onPress={() => setIndex((value) => Math.max(0, value - 1))} />
          <Button.Root label={copy.next} size="sm" variant="secondary" onPress={() => setIndex((value) => Math.min(COUNT - 1, value + 1))} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <DemoRow>
          <Gooey.Root label={copy.loading} variant="loader" size="sm" />
          <Gooey.Root label={copy.loading} variant="loader" size="md" tone="spectrum" />
          <Gooey.Root label={copy.loading} variant="loader" size="lg" tone="spectrum" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizes}>
        <DemoRow>
          <Gooey.Root label={copy.steps} count={4} index={index % 4} size="sm" />
          <Gooey.Root label={copy.steps} count={4} index={index % 4} size="md" tone="neutral" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? format(copy.readout, { index: state.index + 1, count: state.count }) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
