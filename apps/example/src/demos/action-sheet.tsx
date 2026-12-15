import { useCallback, useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { ActionSheet, actionSheetPrimitive, type ActionSheetAction } from "nitro-blocks/action-sheet";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { usePressEcho } from "../shell/PressEcho";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Manage a draft: duplicate it, or delete it after a confirmation. Archive is unavailable.",
    manage: "Manage draft", title: "Manage this draft",
    message: "Choose what to do with the current draft.", duplicate: "Duplicate",
    archive: "Archive", remove: "Delete draft", cancel: "Cancel",
    confirm: "Permanently delete this draft?", selection: "Last choice: {value}", none: "None",
    states: "States",
    statesHint: "A disabled trigger does not open the sheet.",
    disabled: "Draft actions unavailable",
    material: "Liquid Glass",
    controlled: "Controlled",
    controlledHint: "The app owns whether the sheet is open.",
    visibility: "Presentation: {state}, reason {reason}", shown: "open", hidden: "closed",
    controller: "Controller",
    open: "Open from controller",
  },
});

export default function ActionSheetDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [last, setLast] = useState<string>(t.none);
  const echo = usePressEcho();
  // The readout sits in one section; the echo shows the choice wherever the page is scrolled.
  const choose = useCallback((value: string) => {
    setLast(value);
    echo(value)();
  }, [echo]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(t.none);
  const [api] = useState(actionSheetPrimitive.createApi);
  const actions = useMemo<readonly ActionSheetAction[]>(() => [
    { id: "duplicate", label: t.duplicate, onPress: () => choose(t.duplicate) },
    { id: "archive", label: t.archive, disabled: true, onPress() {} },
    {
      id: "delete", label: t.remove, role: "destructive",
      confirm: { message: t.confirm, approveLabel: t.remove, cancelLabel: t.cancel },
      onPress: () => choose(t.remove),
    },
    { id: "cancel", label: t.cancel, role: "cancel", onPress: () => choose(t.cancel) },
  ], [t, choose]);
  const sheet = { label: t.manage, title: t.title, message: t.message, actions };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <ActionSheet.Root {...sheet} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.selection, { value: last })}</Text>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <ActionSheet.Root {...sheet} label={t.disabled} disabled />
      </DemoSection>
      <DemoSection title={t.material} backdrop>
        <ActionSheet.Root {...sheet} />
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledHint}>
        <ActionSheet.Root
          {...sheet}
          open={open}
          onOpenChange={(next, details) => {
            setOpen(next);
            setReason(details.reason ?? t.none);
          }}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(t.visibility, { state: open ? t.shown : t.hidden, reason })}
        </Text>
      </DemoSection>
      <DemoSection title={t.controller}>
        <ActionSheet.Root {...sheet} api={api} />
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
