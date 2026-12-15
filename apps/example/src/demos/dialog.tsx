import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Dialog, dialogPrimitive, type DialogAction, type OverlayBackdrop, type OverlayChangeDetails } from "nitro-blocks/dialog";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { Switch } from "nitro-blocks/switch";
import { TextField } from "nitro-blocks/text-field";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { usePressEcho } from "../shell/PressEcho";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Review a draft and save a private copy of it.",
    variants: "Variants",
    variantsHint: "An alert to acknowledge, and a confirm that asks before a destructive action.",
    alert: "Show alert", alertTitle: "Draft saved",
    alertMessage: "You can pick up where you left off.", confirm: "Confirm discard",
    confirmTitle: "Discard this draft?", confirmMessage: "Your unsaved edits will be lost.",
    custom: "Review draft", customTitle: "Ready to save?", customMessage: "Save a private copy of this draft.",
    save: "Save draft", discard: "Discard", close: "Close", cancel: "Cancel",
    states: "States",
    statesHint: "A disabled trigger does not open the dialog.",
    locked: "Unavailable dialog",
    controlled: "Controlled",
    controlledHint: "The app owns whether the dialog is open.",
    visibility: "Presentation: {state}",
    shown: "open", hidden: "closed",
    material: "Liquid Glass",
    controller: "Controller",
    open: "Open from controller",
    overlay: "Overlay",
    overlayHint: "Dim, blur or no overlay behind the dialog, and whether a tap on it closes the dialog.",
    overlayStyle: "Overlay style", dim: "Dim", blur: "Blur", none: "None",
    tapToDismiss: "Tap overlay to close", overlayDialog: "Open with this overlay",
    lastChange: "Last change: {state} by {source}, reason {reason}", noChange: "No change yet", noReason: "none",
    rename: "Rename draft", renameTitle: "Rename this draft", draftName: "Draft name", draftNameValue: "Spring catalog",
  },
});

export default function DialogDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [open, setOpen] = useState(false);
  const [overlay, setOverlay] = useState<OverlayBackdrop>("dim");
  const [tapToDismiss, setTapToDismiss] = useState(true);
  const [change, setChange] = useState<{ open: boolean; details: OverlayChangeDetails }>();
  const [api] = useState(dialogPrimitive.createApi);
  const echo = usePressEcho();
  const save = useMemo<readonly DialogAction[]>(() => [
    { id: "save", label: t.save, onPress: echo(t.save) },
  ], [t, echo]);
  const discard = useMemo<readonly DialogAction[]>(() => [{
    id: "discard", label: t.discard, destructive: true, onPress: echo(t.discard),
    confirm: { message: t.confirmTitle, approveLabel: t.discard, cancelLabel: t.cancel },
  }], [t, echo]);
  const review = { title: t.customTitle, description: t.customMessage, cancelLabel: t.cancel, actions: save };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <Dialog.Root label={t.custom} variant="custom" {...review} />
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsHint}>
        <Dialog.Root label={t.alert} title={t.alertTitle} description={t.alertMessage} cancelLabel={t.close} />
        <Dialog.Root label={t.confirm} title={t.confirmTitle} description={t.confirmMessage} cancelLabel={t.cancel} variant="confirm" actions={discard} />
      </DemoSection>
      <DemoSection title={t.overlay} description={t.overlayHint}>
        <SegmentedControl.Root
          label={t.overlayStyle}
          value={overlay}
          onValueChange={(value) => setOverlay(value as OverlayBackdrop)}
          options={[
            { value: "dim", label: t.dim },
            { value: "blur", label: t.blur },
            { value: "none", label: t.none },
          ]}
        />
        <Switch.Root label={t.tapToDismiss} value={tapToDismiss} onValueChange={setTapToDismiss} />
        <Dialog.Root
          label={t.overlayDialog}
          variant="custom"
          {...review}
          overlay={overlay}
          dismissOnOverlayPress={tapToDismiss}
          onValueChange={(next, details) => setChange({ open: next, details })}
        />
        <Dialog.Root label={t.rename} title={t.renameTitle} cancelLabel={t.close} variant="custom" overlay={overlay}>
          <Dialog.Trigger />
          <Dialog.Content>
            <Dialog.Title />
            <TextField.Root label={t.draftName} defaultValue={t.draftNameValue} />
            <Dialog.Cancel />
          </Dialog.Content>
        </Dialog.Root>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {change
            ? format(t.lastChange, {
                state: change.open ? t.shown : t.hidden,
                source: change.details.source,
                reason: change.details.reason ?? t.noReason,
              })
            : t.noChange}
        </Text>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <Dialog.Root label={t.locked} {...review} disabled />
      </DemoSection>
      <DemoSection title={t.material} backdrop>
        <Dialog.Root label={t.custom} variant="custom" {...review} />
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledHint}>
        <Dialog.Root label={t.custom} variant="custom" {...review} value={open} onValueChange={setOpen} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.visibility, { state: open ? t.shown : t.hidden })}</Text>
      </DemoSection>
      <DemoSection title={t.controller}>
        <Dialog.Root label={t.custom} variant="custom" {...review} api={api} />
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
