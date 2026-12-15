import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Chip, chipPrimitive } from "nitro-blocks/chip";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleDescription: "The labels of a support ticket: its status, priority and platform.",
    ticketOpen: "Open",
    ticketPriority: "High priority",
    ticketPlatform: "iOS",
    variantsTitle: "Variants",
    variantsDescription: "Primary, secondary, tertiary and soft pills, across semantic colors.",
    primary: "Primary",
    secondary: "Secondary",
    tertiary: "Tertiary",
    soft: "Soft",
    defaultColor: "Default",
    accentColor: "Accent",
    successColor: "Passed",
    warningColor: "Pending",
    dangerColor: "Blocked",
    sizesTitle: "Sizes",
    compositionTitle: "Composition",
    compositionDescription: "A leading icon before the label.",
    small: "Small",
    medium: "Medium",
    large: "Large",
    featured: "Featured",
    verified: "Verified",
    interactiveTitle: "Selectable and removable",
    unread: "Unread",
    design: "Design",
    removeDesign: "Remove Design",
    restore: "Restore Design",
    disabledChip: "Disabled",
    statesTitle: "States",
    statesDescription: "A disabled chip dims and ignores touch, VoiceOver and the agent.",
    controlledTitle: "Controlled",
    controlledDescription: "A filter whose selection lives in this screen's state.",
    filterLabel: "Only assigned to me",
    readout: "Filter active: {state}",
    yes: "Yes",
    no: "No",
    controllerTitle: "Controller",
    controllerLabel: "Pinned",
    toggleAction: "Toggle",
  },
});

export default function ChipDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [assigned, setAssigned] = useState(true);
  const [hasDesign, setHasDesign] = useState(true);
  const api = useMemo(() => chipPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.exampleTitle} description={s.exampleDescription}>
        <DemoRow>
          <Chip.Root label={s.ticketOpen} variant="soft" color="accent" />
          <Chip.Root label={s.ticketPriority} icon="flag.fill" variant="soft" color="danger" />
          <Chip.Root label={s.ticketPlatform} variant="secondary" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={s.variantsTitle} description={s.variantsDescription}>
        <DemoRow>
          <Chip.Root label={s.primary} variant="primary" color="accent" />
          <Chip.Root label={s.secondary} variant="secondary" color="accent" />
          <Chip.Root label={s.tertiary} variant="tertiary" color="accent" />
          <Chip.Root label={s.soft} variant="soft" color="accent" />
        </DemoRow>
        <DemoRow>
          <Chip.Root label={s.defaultColor} variant="soft" color="default" />
          <Chip.Root label={s.accentColor} variant="soft" color="accent" />
          <Chip.Root label={s.successColor} variant="soft" color="success" />
          <Chip.Root label={s.warningColor} variant="soft" color="warning" />
          <Chip.Root label={s.dangerColor} variant="soft" color="danger" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <DemoRow>
          <Chip.Root label={s.small} size="sm" variant="primary" />
          <Chip.Root label={s.medium} size="md" variant="primary" />
          <Chip.Root label={s.large} size="lg" variant="primary" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={s.compositionTitle} description={s.compositionDescription}>
        <DemoRow>
          <Chip.Root label={s.featured} icon="star.fill" variant="soft" color="warning" />
          <Chip.Root label={s.verified} icon="checkmark.seal.fill" variant="soft" color="success" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={s.interactiveTitle}>
        <DemoRow>
          <Chip.Root label={s.unread} variant="secondary" defaultSelected onToggle={() => {}} />
          {hasDesign ? (
            <Chip.Root
              label={s.design}
              icon="paintbrush.fill"
              variant="soft"
              color="accent"
              defaultSelected
              removeLabel={s.removeDesign}
              removeSlot={<Chip.Remove />}
              onRemove={() => setHasDesign(false)}
            >
              <Chip.Leading />
              <Chip.Label />
            </Chip.Root>
          ) : (
            <Button.Root
              label={s.restore}
              size="sm"
              variant="secondary"
              onPress={() => setHasDesign(true)}
            />
          )}
        </DemoRow>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <DemoRow>
          <Chip.Root label={s.disabledChip} variant="secondary" disabled />
        </DemoRow>
      </DemoSection>

      <DemoSection title={s.controlledTitle} description={s.controlledDescription}>
        <DemoRow>
          <Chip.Root
            label={s.filterLabel}
            icon="person.fill"
            variant="secondary"
            selected={assigned}
            onToggle={setAssigned}
          />
        </DemoRow>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.readout, { state: assigned ? s.yes : s.no })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <DemoRow>
          <Chip.Root label={s.controllerLabel} variant="secondary" selectable api={api} />
          <Button.Root
            label={s.toggleAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.toggle("api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
