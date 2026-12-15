import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Popover, popoverPrimitive, type PopoverAction } from "nitro-blocks/popover";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Explain who can view a shared draft, with an action to copy its link.",
    share: "Sharing details", title: "Who can view this draft?",
    message: "Invited team members can view the draft. Only you can change the sharing settings.",
    close: "Close", copy: "Copy link", copied: "Link copied",
    sizes: "Sizes",
    sizesHint: "Small, medium and large, with the arrow pointing up, down, left or right.",
    sm: "Small", md: "Medium", lg: "Large", left: "Arrow left", right: "Arrow right",
    states: "States",
    statesHint: "A disabled trigger does not open the popover.",
    disabled: "Sharing unavailable",
    controlled: "Controlled",
    controlledHint: "The app owns whether the popover is open.",
    visibility: "Presentation: {state}", shown: "open", hidden: "closed",
    material: "Liquid Glass",
    controller: "Controller",
    open: "Open from controller",
  },
});

export default function PopoverDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [api] = useState(popoverPrimitive.createApi);
  const actions = useMemo<readonly PopoverAction[]>(() => [
    { id: "copy", label: t.copy, onPress: () => setCopied(true) },
  ], [t]);
  const details = { title: t.title, message: t.message, closeLabel: t.close };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <Popover.Root label={t.share} {...details} actions={actions} />
        {copied && <Text {...textStyle(tokens, "footnote", tokens.colors.success)}>{t.copied}</Text>}
      </DemoSection>
      <DemoSection title={t.sizes} description={t.sizesHint}>
        <DemoRow>
          <Popover.Root label={t.sm} {...details} size="sm" arrow="up" />
          <Popover.Root label={t.md} {...details} size="md" arrow="down" />
          <Popover.Root label={t.lg} {...details} size="lg" />
        </DemoRow>
        <DemoRow>
          <Popover.Root label={t.left} {...details} size="sm" arrow="left" />
          <Popover.Root label={t.right} {...details} size="sm" arrow="right" />
        </DemoRow>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <Popover.Root label={t.disabled} {...details} disabled />
      </DemoSection>
      <DemoSection title={t.material} backdrop>
        <Popover.Root label={t.share} {...details} />
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledHint}>
        <Popover.Root label={t.share} {...details} open={open} onOpenChange={setOpen} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.visibility, { state: open ? t.shown : t.hidden })}</Text>
      </DemoSection>
      <DemoSection title={t.controller}>
        <Popover.Root label={t.share} {...details} api={api} />
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
