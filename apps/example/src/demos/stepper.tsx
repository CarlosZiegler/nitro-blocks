import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Stepper, stepperPrimitive } from "nitro-blocks/stepper";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "The party size of a table booking, with a formatted value.",
    guests: "Guests",
    guestsHint: "Adults and children in the party",
    guestsFormat: "{value} guests",
    variants: "Variants",
    variantsDescription: "Default, as above, or outlined. Native UIStepper on iOS.",
    retries: "Retry attempts",
    wrappingTitle: "Wrapping",
    wrappingDescription: "With wraps, the value goes from the maximum back to the minimum.",
    hour: "Reminder hour",
    hourHint: "Wraps around from 12 back to 1",
    hourFormat: "{value}:00",
    sizesTitle: "Sizes",
    small: "Small stepper",
    large: "Large stepper",
    statesTitle: "States",
    statesDescription: "Disabled at a plan limit.",
    locked: "Plan seat limit",
    controlledTitle: "Controlled",
    fontSize: "Editor font size",
    ptFormat: "{value} pt",
    readout: "Committed value: {value} pt",
    controllerTitle: "Controller",
    copies: "Print copies",
    decAction: "Decrement",
    incAction: "Increment",
    setFive: "Set to 5",
  },
});

export default function StepperDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [fontSize, setFontSize] = useState(16);
  const api = useMemo(() => stepperPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <Stepper.Root
          label={s.guests}
          hint={s.guestsHint}
          min={1}
          max={12}
          defaultValue={2}
          formatValue={(value) => format(s.guestsFormat, { value })}
        />
      </DemoSection>

      <DemoSection title={s.variants} description={s.variantsDescription}>
        <Stepper.Root
          label={s.retries}
          variant="outlined"
          min={0}
          max={5}
          defaultValue={3}
        />
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.sm }}>
          <Stepper.Root label={s.small} size="sm" variant="outlined" min={0} max={10} defaultValue={2} />
          <Stepper.Root label={s.large} size="lg" variant="outlined" min={0} max={10} defaultValue={6} />
        </View>
      </DemoSection>

      <DemoSection title={s.wrappingTitle} description={s.wrappingDescription}>
        <Stepper.Root
          label={s.hour}
          hint={s.hourHint}
          min={1}
          max={12}
          wraps
          defaultValue={12}
          formatValue={(value) => format(s.hourFormat, { value })}
        />
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <Stepper.Root label={s.locked} min={1} max={10} defaultValue={5} disabled />
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <Stepper.Root
          label={s.fontSize}
          min={12}
          max={28}
          step={2}
          value={fontSize}
          onValueChange={setFontSize}
          formatValue={(value) => format(s.ptFormat, { value })}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.readout, { value: fontSize })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <Stepper.Root label={s.copies} min={1} max={10} defaultValue={1} api={api} />
        <DemoRow>
          <Button.Root
            label={s.decAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.decrement("api");
            }}
          />
          <Button.Root
            label={s.incAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.increment("api");
            }}
          />
          <Button.Root
            label={s.setFive}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setValue(5, "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
