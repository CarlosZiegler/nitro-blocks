import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Alert, alertPrimitive } from "nitro-blocks/alert";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { usePressEcho } from "../shell/PressEcho";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "A photo library confirms a save with Undo and warns that storage is almost full.",
    savedTitle: "Library saved",
    savedBody: "Your changes are on this device.",
    spaceTitle: "Storage is almost full",
    spaceBody: "Free some space before the next backup.",
    undo: "Undo",
    showAgain: "Show warning again",
    infoTitle: "Sync is paused",
    infoBody: "It resumes when you are back online.",
    accentTitle: "New in this version",
    accentBody: "Rings now show a live value.",
    dangerTitle: "Could not upload",
    dangerBody: "Check the connection and try again.",
    variantsTitle: "Variants",
    variantsBody: "Default, accent and danger intents, then the solid and outline styles.",
    solidTitle: "Backup finished",
    solidBody: "Every album is stored.",
    outlineTitle: "Review needed",
    outlineBody: "Two items are waiting.",
    controlledTitle: "Controlled",
    controlledBody: "The screen decides when the alert is open.",
    show: "Show alert",
    dismiss: "Dismiss",
    open: "Open",
    closed: "Closed",
    controllerTitle: "Controller",
    read: "Read state",
    missing: "No controller",
  },
});

export default function AlertDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const echo = usePressEcho();
  const [open, setOpen] = useState(true);
  const [warning, setWarning] = useState(true);
  const [api] = useState(() => alertPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        <Alert.Root
          title={copy.savedTitle}
          description={copy.savedBody}
          intent="success"
          variant="soft"
          action={
            <Button.Root
              label={copy.undo}
              size="sm"
              variant="secondary"
              layout={{ alignSelf: "flex-start" }}
              onPress={echo(copy.undo)}
            />
          }
        />
        <Alert.Root
          title={copy.spaceTitle}
          description={copy.spaceBody}
          intent="warning"
          variant="soft"
          open={warning}
          onClose={() => setWarning(false)}
        />
        {warning ? null : (
          <Button.Root
            label={copy.showAgain}
            size="sm"
            variant="secondary"
            layout={{ alignSelf: "flex-start" }}
            onPress={() => setWarning(true)}
          />
        )}
      </DemoSection>

      <DemoSection title={copy.variantsTitle} description={copy.variantsBody}>
        <Alert.Root title={copy.infoTitle} description={copy.infoBody} intent="default" />
        <Alert.Root title={copy.accentTitle} description={copy.accentBody} intent="accent" variant="soft" />
        <Alert.Root title={copy.dangerTitle} description={copy.dangerBody} intent="danger" variant="soft" />
        <Alert.Root title={copy.solidTitle} description={copy.solidBody} intent="success" variant="solid" />
        <Alert.Root title={copy.outlineTitle} description={copy.outlineBody} intent="accent" variant="outline" />
      </DemoSection>

      <DemoSection title={copy.controlledTitle} description={copy.controlledBody}>
        <Alert.Root
          title={copy.savedTitle}
          description={copy.savedBody}
          intent="success"
          open={open}
          live
          onClose={() => setOpen(false)}
          api={api}
        />
        <Text {...muted}>{open ? copy.open : copy.closed}</Text>
        <DemoRow>
          <Button.Root label={copy.show} size="sm" variant="secondary" onPress={() => setOpen(true)} />
          <Button.Root
            label={copy.dismiss}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.dismiss("api");
              setOpen(false);
            }}
          />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controllerTitle}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? (state.open ? copy.open : copy.closed) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
