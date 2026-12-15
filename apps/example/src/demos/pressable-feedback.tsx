import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Icon } from "nitro-blocks/icon";
import {
  PressableFeedback,
  pressableFeedbackPrimitive,
  type PressFeedback,
} from "nitro-blocks/pressable-feedback";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Album and storage rows: any content becomes one accessible button with native press feedback.",
    album: "Summer in Lisbon",
    albumMeta: "248 photos · Shared",
    openAlbum: "Open album Summer in Lisbon",
    row: "Storage",
    rowMeta: "42 GB of 128 GB used",
    openStorage: "Open storage",
    variants: "Variants",
    variantsHint: "The press feedback: scale, highlight, opacity or none. Reduced motion dims instantly instead.",
    scale: "Scale",
    highlight: "Highlight",
    opacity: "Opacity",
    none: "None",
    longPress: "Long press",
    longPressHint: "Hold to show options. VoiceOver lists the same action by name.",
    note: "Grocery list",
    noteMeta: "Milk, eggs, coffee",
    openNote: "Open note Grocery list",
    showOptions: "Show options",
    pin: "Pin note",
    unpin: "Unpin note",
    done: "Done",
    readout: "Opened {opened} · Options {options}",
    states: "States",
    disabled: "Unavailable album",
    controller: "Controller",
    controllerHint: "The agent and the app press the content through its controller.",
    pressFromApp: "Press from the app",
  },
});

const looks: { feedback: PressFeedback; key: "scale" | "highlight" | "opacity" | "none" }[] = [
  { feedback: "scale", key: "scale" },
  { feedback: "highlight", key: "highlight" },
  { feedback: "opacity", key: "opacity" },
  { feedback: "none", key: "none" },
];

function Card({ title, meta, symbol }: { title: string; meta: string; symbol: string }) {
  const { tokens } = useTheme();
  return (
    <View
      layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md, padding: tokens.spacing.lg }}
      style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card, cornerCurve: "continuous" }}
    >
      <View
        layout={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
        style={{ background: tokens.colors.accentSoft, cornerRadius: tokens.radius.md, cornerCurve: "continuous" }}
      >
        <Icon symbol={symbol} size={24} color={tokens.colors.accentSoftForeground} resizeMode="contain" />
      </View>
      <View layout={{ flex: 1, gap: tokens.spacing.xxs }}>
        <Text {...textStyle(tokens, "headline")}>{title}</Text>
        <Text {...textStyle(tokens, "subheadline", tokens.colors.muted)}>{meta}</Text>
      </View>
      <Icon symbol="chevron.right" size={14} color={tokens.colors.muted} resizeMode="contain" />
    </View>
  );
}

function Tile({ children }: { children: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View
      layout={{ width: 76, height: 76, alignItems: "center", justifyContent: "center" }}
      style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card, cornerCurve: "continuous" }}
    >
      {children}
    </View>
  );
}

export default function PressableFeedbackDemo() {
  const t = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [opened, setOpened] = useState(0);
  const [options, setOptions] = useState(0);
  const [showOptions, setShowOptions] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [api] = useState(pressableFeedbackPrimitive.createApi);
  // Stable styles keep the resolver memoized across renders.
  const cardCorners = useMemo(() => ({ root: () => ({ style: { cornerRadius: tokens.radius.card } }) }), [tokens]);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <PressableFeedback.Root label={t.openAlbum} onPress={echo(t.openAlbum)}>
          <Card title={t.album} meta={t.albumMeta} symbol="photo.on.rectangle" />
        </PressableFeedback.Root>
        <PressableFeedback.Root label={t.openStorage} feedback="highlight" styles={cardCorners} onPress={echo(t.openStorage)}>
          <Card title={t.row} meta={t.rowMeta} symbol="internaldrive" />
        </PressableFeedback.Root>
      </DemoSection>

      <DemoSection title={t.variants} description={t.variantsHint}>
        <DemoRow>
          {looks.map(({ feedback, key }) => (
            <PressableFeedback.Root
              key={feedback}
              label={t[key]}
              feedback={feedback}
              styles={cardCorners}
              onPress={echo(t[key])}
            >
              <Tile>
                <Text {...textStyle(tokens, "footnote")} fontWeight="semibold">
                  {t[key]}
                </Text>
              </Tile>
            </PressableFeedback.Root>
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.longPress} description={t.longPressHint}>
        <PressableFeedback.Root
          label={t.openNote}
          agentId="note"
          api={api}
          onPress={() => {
            setShowOptions(false);
            setOpened((count) => count + 1);
          }}
          onLongPress={() => {
            setShowOptions(true);
            setOptions((count) => count + 1);
          }}
          longPressLabel={t.showOptions}
        >
          <Card title={t.note} meta={t.noteMeta} symbol={pinned ? "pin.fill" : "note.text"} />
        </PressableFeedback.Root>
        {showOptions && (
          <DemoRow>
            <Button.Root label={pinned ? t.unpin : t.pin} icon="pin" variant="secondary" onPress={() => {
              setPinned(!pinned);
              setShowOptions(false);
            }} />
            <Button.Root label={t.done} variant="ghost" onPress={() => setShowOptions(false)} />
          </DemoRow>
        )}
        <Text {...readout}>{format(t.readout, { opened, options })}</Text>
      </DemoSection>

      <DemoSection title={t.states}>
        <PressableFeedback.Root label={t.disabled} disabled onPress={echo(t.disabled)}>
          <Card title={t.album} meta={t.albumMeta} symbol="photo.on.rectangle" />
        </PressableFeedback.Root>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <DemoRow>
          <Button.Root label={t.pressFromApp} variant="outline" size="sm" onPress={() => void api.current?.press("api")} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
