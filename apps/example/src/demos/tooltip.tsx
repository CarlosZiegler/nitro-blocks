import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Chip } from "nitro-blocks/chip";
import { IconButton } from "nitro-blocks/icon-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { Tooltip, tooltipPrimitive } from "nitro-blocks/tooltip";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  hold: "A message toolbar: hold a button, or hover with a pointer, to name its action.",
  archive: "Archive", archiveTip: "Archive conversation", share: "Share", shareTip: "Share with your team",
  remove: "Delete", removeTip: "Move to trash", more: "More", moreTip: "More actions",
  variants: "Variants",
  variantsHint: "A rich tooltip adds a title and an action to the plain label.",
  composition: "Composition",
  compositionHint: "A tooltip without its arrow, and one on a chip instead of a button.",
  placement: "Placement",
  placementHint: "Show the tooltip above, below, before or after its control.",
  top: "Top", bottom: "Bottom", start: "Start", end: "End", tipOn: "Shown on the {side}",
  sync: "Sync", syncTitle: "Sync is paused", syncText: "Changes stay on this device until you are back online.",
  learn: "Learn more", learned: "Opened help",
  states: "States",
  statesHint: "A disabled tooltip never shows.",
  disabled: "Not available", disabledTip: "You will never see this",
  noArrow: "No arrow", chip: "Draft", chipTip: "Only you can see drafts",
  controlled: "Controlled",
  controlledHint: "The app owns whether the tooltip is open, for a one-time tip.",
  readout: "Open: {open} · Reason: {reason}", yes: "yes", no: "no", none: "none",
  controller: "Controller",
  show: "Show tooltip", hide: "Hide tooltip", teach: "Swipe left on a message to archive it",
} });

export default function TooltipDemo() {
  const s = useStrings(catalog);
  const { tokens } = useTheme();
  const [learned, setLearned] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | undefined>();
  const [api] = useState(tooltipPrimitive.createApi);
  const press = () => {};
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.hold}>
        <DemoRow>
          <Tooltip.Root content={s.archiveTip}><IconButton.Root label={s.archive} icon="tray" variant="secondary" onPress={press} /></Tooltip.Root>
          <Tooltip.Root content={s.shareTip}><IconButton.Root label={s.share} icon="square.and.arrow.up" variant="secondary" onPress={press} /></Tooltip.Root>
          <Tooltip.Root content={s.removeTip}><IconButton.Root label={s.remove} icon="xmark" variant="secondary" onPress={press} /></Tooltip.Root>
          <Tooltip.Root content={s.moreTip}><IconButton.Root label={s.more} icon="ellipsis" variant="secondary" onPress={press} /></Tooltip.Root>
        </DemoRow>
      </DemoSection>
      <DemoSection title={s.variants} description={s.variantsHint}>
        <Tooltip.Root variant="rich" title={s.syncTitle} content={s.syncText} actionLabel={s.learn}
          placement="bottom" onAction={() => setLearned(true)}>
          <Button.Root label={s.sync} variant="secondary" onPress={press} />
        </Tooltip.Root>
        {learned && <Text {...textStyle(tokens, "footnote", tokens.colors.success)}>{s.learned}</Text>}
      </DemoSection>
      <DemoSection title={s.composition} description={s.compositionHint}>
        <DemoRow>
          <Tooltip.Root content={s.archiveTip} arrow={false}>
            <Button.Root label={s.noArrow} variant="secondary" size="sm" onPress={press} />
          </Tooltip.Root>
          <Tooltip.Root content={s.chipTip}>
            <Chip.Root label={s.chip} variant="soft" selectable />
          </Tooltip.Root>
        </DemoRow>
      </DemoSection>
      <DemoSection title={s.placement} description={s.placementHint}>
        <DemoRow>
          {(["top", "bottom", "start", "end"] as const).map((side) => (
            <Tooltip.Root key={side} placement={side} content={format(s.tipOn, { side: s[side] })}>
              <Button.Root label={s[side]} variant="secondary" size="sm" onPress={press} />
            </Tooltip.Root>
          ))}
        </DemoRow>
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <DemoRow>
          <Tooltip.Root content={s.disabledTip} disabled>
            <Button.Root label={s.disabled} variant="secondary" size="sm" onPress={press} />
          </Tooltip.Root>
        </DemoRow>
      </DemoSection>
      <DemoSection title={s.controlled} description={s.controlledHint}>
        <Tooltip.Root content={s.teach} placement="bottom" api={api} open={open}
          onOpenChange={(next, details) => { setOpen(next); setReason(details.reason); }}>
          <IconButton.Root label={s.archive} icon="tray" variant="secondary" onPress={press} />
        </Tooltip.Root>
        <FormReadout>{format(s.readout, { open: open ? s.yes : s.no, reason: reason ?? s.none })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.show} onPress={() => api.current?.open()} />
          <FormAction label={s.hide} onPress={() => api.current?.close()} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
