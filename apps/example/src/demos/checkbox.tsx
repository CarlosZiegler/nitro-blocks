import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Checkbox, checkboxPrimitive, type CheckboxValue } from "nitro-blocks/checkbox";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "Filters for a project search.",
    includeArchived: "Include archived",
    includeArchivedHint: "Show completed projects in search results",
    onlyMine: "Only projects I own",
    variants: "Variants",
    variantsDescription: "Tri-state mixed for a parent of many items, and semantic intent colors.",
    selectAll: "Select all projects",
    partiallySelected: "Partially selected",
    approvedIntent: "Mark build approved",
    dangerIntent: "Delete draft on exit",
    sizesTitle: "Sizes",
    small: "Small checkbox",
    medium: "Medium checkbox",
    large: "Large checkbox",
    statesTitle: "States",
    statesDescription: "Disabled, unchecked and checked.",
    disabledOff: "Disabled unchecked",
    disabledOn: "Disabled checked",
    controlledTitle: "Controlled",
    controlledLabel: "Email release notes",
    controlledReadout: "Current value: {value}",
    controllerTitle: "Controller",
    controllerLabel: "Sync offline cache",
    toggleAction: "Toggle",
    mixedAction: "Set mixed",
    clearAction: "Clear",
  },
});

export default function CheckboxDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [controlled, setControlled] = useState<CheckboxValue>(true);
  const api = useMemo(() => checkboxPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <View layout={{ gap: tokens.spacing.sm }}>
          <Checkbox.Root
            label={s.includeArchived}
            hint={s.includeArchivedHint}
            defaultValue
          />
          <Checkbox.Root label={s.onlyMine} />
        </View>
      </DemoSection>

      <DemoSection title={s.variants} description={s.variantsDescription}>
        <View layout={{ gap: tokens.spacing.sm }}>
          <Checkbox.Root
            label={s.selectAll}
            variant="mixed"
            defaultValue="mixed"
            mixedLabel={s.partiallySelected}
          />
          <Checkbox.Root label={s.approvedIntent} color="success" defaultValue />
          <Checkbox.Root label={s.dangerIntent} color="danger" defaultValue />
        </View>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.xs }}>
          <Checkbox.Root label={s.small} size="sm" defaultValue />
          <Checkbox.Root label={s.medium} size="md" defaultValue />
          <Checkbox.Root label={s.large} size="lg" defaultValue />
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <View layout={{ gap: tokens.spacing.xs }}>
          <Checkbox.Root label={s.disabledOff} disabled />
          <Checkbox.Root label={s.disabledOn} defaultValue disabled />
        </View>
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <Checkbox.Root
          label={s.controlledLabel}
          value={controlled}
          onValueChange={setControlled}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.controlledReadout, { value: String(controlled) })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <Checkbox.Root
          label={s.controllerLabel}
          variant="mixed"
          mixedLabel={s.partiallySelected}
          api={api}
        />
        <DemoRow>
          <Button.Root
            label={s.toggleAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.toggle("api");
            }}
          />
          <Button.Root
            label={s.mixedAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setChecked("mixed", "api");
            }}
          />
          <Button.Root
            label={s.clearAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setChecked(false, "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
