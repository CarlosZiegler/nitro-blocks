import { useEffect, useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Toast, createToaster, toastPrimitive, type Toaster, type ToastIntent, type ToastPlacement } from "nitro-blocks/toast";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Archive a draft and undo it from the toast. An actionable toast stays until it is dismissed.",
    material: "Liquid Glass",
    saved: "Draft saved", copied: "Link copied", dismiss: "Dismiss",
    variants: "Variants",
    variantsHint: "One toast per intent: default, accent, success, warning and danger.",
    default: "Default", accent: "Accent", success: "Success", warning: "Warning", danger: "Danger",
    defaultMessage: "Your edits are ready to review.", accentMessage: "A new draft was created.",
    successMessage: "All changes were saved.", warningMessage: "Storage is nearly full.",
    dangerMessage: "The draft could not be uploaded.",
    placement: "Placement",
    placementHint: "Show toasts from the top or the bottom of the screen.",
    top: "Top", bottom: "Bottom",
    archive: "Archive draft", archived: "Draft archived", undo: "Undo",
    restored: "Draft restored", status: "Active: {count} · Placement: {placement}",
    controller: "Controller",
    show: "Show from controller", reset: "Dismiss all",
    showAgain: "Show previews again",
  },
});
const intents: readonly ToastIntent[] = ["default", "accent", "success", "warning", "danger"];
/**
 * A touch that shows a success, warning or error toast is felt through the toast's notification,
 * so its button stays silent: one haptic per event.
 */
const silentFor = (intent: ToastIntent) =>
  intent === "success" || intent === "warning" || intent === "danger" ? "none" : undefined;

export default function ToastDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [preview] = useState(() => {
    const toaster = createToaster();
    showPreviews(toaster);
    return toaster;
  });
  function showPreviews(target: Toaster) {
    target.show({ message: t.saved, intent: "success", persistent: true });
    target.show({ message: t.copied, intent: "accent", persistent: true, icon: "link" });
  }
  const [previewCount, setPreviewCount] = useState(2);
  useEffect(() => preview.subscribe(() => setPreviewCount(preview.getItems().length)), [preview]);
  const [toaster] = useState(createToaster);
  const [api] = useState(toastPrimitive.createApi);
  const [placement, setPlacement] = useState<ToastPlacement>("top");
  const [count, setCount] = useState(0);
  useEffect(() => toaster.subscribe(() => setCount(toaster.getItems().length)), [toaster]);
  useEffect(() => () => { toaster.dispose(); }, [toaster]);
  return (
    <View layout={{ flex: 1 }}>
      <DemoPage>
        <DemoSection title={t.example} description={t.exampleHint}>
          <Button.Root label={t.archive} variant="secondary" haptic={silentFor("success")} onPress={({ source }) => {
            toaster.show({
              message: t.archived, intent: "success", persistent: true,
              action: { id: "undo", label: t.undo, onPress: (details) => {
                toaster.show({ message: t.restored, intent: "success" }, details.source);
              } },
            }, source);
          }} />
        </DemoSection>
        <DemoSection title={t.variants} description={t.variantsHint}>
          <DemoRow>
            {intents.map((intent) => (
              <Button.Root key={intent} label={t[intent]} variant="secondary" haptic={silentFor(intent)} onPress={({ source }) => {
                toaster.show({ message: t[`${intent}Message`], intent }, source);
              }} />
            ))}
          </DemoRow>
        </DemoSection>
        <DemoSection title={t.placement} description={t.placementHint}>
          <DemoRow>
            {(["top", "bottom"] as const).map((side) => (
              <Button.Root key={side} label={t[side]} variant="secondary" haptic={silentFor("success")} onPress={({ source }) => {
                setPlacement(side);
                toaster.show({ message: t.saved, intent: "success" }, source);
              }} />
            ))}
          </DemoRow>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.status, { count, placement: t[placement] })}</Text>
        </DemoSection>
        <DemoSection title={t.material} backdrop>
          <View layout={{ height: 128 }}>
            <Toast.Region toaster={preview} dismissLabel={t.dismiss} layout={{ left: 0, right: 0, bottom: 0 }} />
          </View>
          {previewCount < 2 ? (
            <Button.Root label={t.showAgain} size="sm" variant="secondary" layout={{ alignSelf: "flex-start" }} onPress={() => {
              preview.dismissAll();
              showPreviews(preview);
            }} />
          ) : null}
        </DemoSection>
        <DemoSection title={t.controller}>
          <DemoRow>
            <Button.Root label={t.show} variant="secondary" onPress={() => { api.current?.show({ message: t.saved, intent: "success" }); }} />
            <Button.Root label={t.reset} variant="secondary" onPress={() => { api.current?.dismissAll(); }} />
          </DemoRow>
        </DemoSection>
      </DemoPage>
      <Toast.Region
        toaster={toaster}
        placement={placement}
        api={api}
        dismissLabel={t.dismiss}
        layout={placement === "top"
          ? { top: insets.top + tokens.spacing.xl }
          : { bottom: insets.bottom + tokens.spacing.xxxl * 2 }}
      />
    </View>
  );
}
