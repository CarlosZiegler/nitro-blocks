import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Switch, switchPrimitive } from "nitro-blocks/switch";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "Notification settings for a project app.",
    notifications: "Notifications",
    notificationsHint: "Deliver alerts for mentions and build status",
    variants: "Variants",
    variantsDescription: "Tonal switches and semantic intent colors.",
    backgroundSync: "Background sync",
    backgroundSyncHint: "Keep offline projects updated automatically",
    autoSave: "Auto-save drafts",
    maintenanceLock: "Maintenance lock",
    statesTitle: "States",
    statesDescription: "Disabled, off and on.",
    disabledOff: "Disabled off",
    disabledOn: "Disabled on",
    controlledTitle: "Controlled",
    controlledLabel: "Cellular downloads",
    controlledReadout: "Current value: {value}",
    onLabel: "On",
    offLabel: "Off",
    controllerTitle: "Controller",
    controllerLabel: "Telemetry",
    toggleAction: "Toggle",
    enableAction: "Turn on",
    disableAction: "Turn off",
  },
});

export default function SwitchDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [controlled, setControlled] = useState(true);
  const api = useMemo(() => switchPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <Switch.Root
          label={s.notifications}
          hint={s.notificationsHint}
          defaultValue
        />
      </DemoSection>

      <DemoSection title={s.variants} description={s.variantsDescription}>
        <View layout={{ gap: tokens.spacing.md }}>
          <Switch.Root
            label={s.backgroundSync}
            hint={s.backgroundSyncHint}
            variant="tonal"
            defaultValue
          />
          <Switch.Root label={s.autoSave} color="success" defaultValue />
          <Switch.Root label={s.maintenanceLock} color="danger" defaultValue />
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <View layout={{ gap: tokens.spacing.sm }}>
          <Switch.Root label={s.disabledOff} disabled />
          <Switch.Root label={s.disabledOn} defaultValue disabled />
        </View>
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <Switch.Root
          label={s.controlledLabel}
          value={controlled}
          onValueChange={setControlled}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.controlledReadout, { value: controlled ? s.onLabel : s.offLabel })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <Switch.Root label={s.controllerLabel} api={api} />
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
            label={s.enableAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setChecked(true, "api");
            }}
          />
          <Button.Root
            label={s.disableAction}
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
