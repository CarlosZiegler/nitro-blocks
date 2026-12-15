import { useMemo, useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { hasIcon, Icon } from "nitro-blocks/icon";
import {
  ReorderableList,
  reorderableListPrimitive,
  type ReorderLabels,
  type ReorderMove,
} from "nitro-blocks/reorderable-list";
import { textStyle, useTheme, type IntentColor } from "nitro-blocks/theme";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "The controls of a Control Center panel, in the order a person sets.",
    controller: "Controller",
    controllerNote: "The api moves a row through the same path as a drag and the agent.",
    controlCenter: "Control Center",
    note: "Drag a handle to change the order. VoiceOver and TalkBack offer the same moves as actions.",
    footer: "The order stays while the app runs. Leave this screen and come back to check.",
    flashlight: "Flashlight",
    timer: "Timer",
    calculator: "Calculator",
    camera: "Camera",
    scanner: "Code Scanner",
    darkMode: "Dark Mode",
    lowPower: "Low Power Mode",
    hearing: "Hearing",
    magnifier: "Magnifier",
    notes: "Quick Note",
    recorder: "Voice Memos",
    wallet: "Wallet",
    moveUp: "Move up",
    moveDown: "Move down",
    moveToTop: "Move to top",
    moveToBottom: "Move to bottom",
    position: "{name}, position {position} of {total}",
    lastEvent: "Last event: {event}",
    none: "none",
    commit: "{name} to position {position} · {source} · {reason}",
    cancel: "{name} stayed · {source} · {reason}",
    reset: "Reset order",
    firstToEnd: "Move first to bottom (api)",
  },
});

type Control = { key: string; label: string; symbol: string; tint: IntentColor | "default" };

const controls: readonly { key: keyof (typeof strings)["en"]; symbol: string; tint: Control["tint"] }[] = [
  { key: "flashlight", symbol: "flashlight.on.fill", tint: "warning" },
  { key: "timer", symbol: "timer", tint: "accent" },
  { key: "calculator", symbol: "plusminus", tint: "default" },
  { key: "camera", symbol: "camera.fill", tint: "default" },
  { key: "scanner", symbol: "qrcode.viewfinder", tint: "accent" },
  { key: "darkMode", symbol: "circle.lefthalf.filled", tint: "default" },
  { key: "lowPower", symbol: "battery.25percent", tint: "warning" },
  { key: "hearing", symbol: "ear", tint: "accent" },
  { key: "magnifier", symbol: "plus.magnifyingglass", tint: "default" },
  { key: "notes", symbol: "note.text", tint: "warning" },
  { key: "recorder", symbol: "waveform", tint: "danger" },
  { key: "wallet", symbol: "wallet.pass.fill", tint: "success" },
];

const ROW_HEIGHT = 56;

type Corner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

// The order outlives the screen while the app runs, like a saved preference would.
let savedOrder: readonly string[] | undefined;

function ReorderableListIntro() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  return (
    <View layout={{ gap: tokens.spacing.xxxl, paddingBottom: tokens.spacing.md }}>
      <DemoIntro />
      <DemoSection title={t.example} description={t.exampleNote}>
        <View
          layout={{
            paddingVertical: tokens.spacing.sm,
            paddingHorizontal: tokens.spacing.md,
          }}
          style={{
            background: tokens.colors.surface,
            cornerRadius: tokens.radius.md,
            cornerCurve: "continuous",
          }}
        >
          <Text {...textStyle(tokens, "subheadline")} fontWeight="semibold">
            {t.controlCenter}
          </Text>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)} layout={{ paddingTop: 2 }}>
            {t.note}
          </Text>
        </View>
      </DemoSection>
    </View>
  );
}

export default function ReorderableListDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const items = useMemo<Control[]>(
    () => controls.map((control) => ({ key: control.key, label: t[control.key], symbol: control.symbol, tint: control.tint })),
    [t],
  );
  const [order, setOrder] = useState<readonly string[]>(() => savedOrder ?? items.map((item) => item.key));
  const [event, setEvent] = useState<string>(t.none);
  const [api] = useState(() => reorderableListPrimitive.createApi());
  const labels = useMemo<ReorderLabels>(
    () => ({
      movePrevious: t.moveUp,
      moveNext: t.moveDown,
      moveToStart: t.moveToTop,
      moveToEnd: t.moveToBottom,
      position: (name, position, total) => format(t.position, { name, position, total }),
    }),
    [t],
  );
  const nameOf = (key: string) => items.find((item) => item.key === key)?.label ?? key;
  const apply = (move: ReorderMove) => {
    savedOrder = move.order;
    setOrder(move.order);
  };

  // Keep the header mounted when the snapshot changes so text and fill theme together.
  const header = useMemo(() => <ReorderableListIntro />, []);
  const footer = (
    <View layout={{ paddingTop: tokens.spacing.xxxl }}>
      <DemoSection title={t.controller} description={t.controllerNote}>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{t.footer}</Text>
        <Text {...textStyle(tokens, "footnote")}>{format(t.lastEvent, { event })}</Text>
        <Button.Root
          label={t.firstToEnd}
          variant="secondary"
          onPress={() => {
            const first = order[0];
            if (first !== undefined) api.current?.moveToEnd(first);
          }}
        />
        <Button.Root
          label={t.reset}
          variant="tertiary"
          onPress={() => {
            savedOrder = undefined;
            setOrder(items.map((item) => item.key));
          }}
        />
      </DemoSection>
    </View>
  );

  return (
    <ReorderableList.Root
      items={items}
      order={order}
      label={t.controlCenter}
      labels={labels}
      api={api}
      header={header}
      footer={footer}
      contentPadding={{
        top: insets.top + tokens.spacing.lg,
        left: tokens.spacing.gutter,
        right: tokens.spacing.gutter,
        bottom: insets.bottom + CONTROL_BAR_CLEARANCE,
      }}
      itemHeight={ROW_HEIGHT}
      onReorderRequest={apply}
      onReorderCommit={(move, { source, reason }) =>
        setEvent(format(t.commit, { name: nameOf(move.key), position: move.to + 1, source, reason }))
      }
      onReorderCancel={({ key, source, reason }) => setEvent(format(t.cancel, { name: nameOf(key), source, reason }))}
      renderItem={(item, { index }) => <ControlRow control={item} first={index === 0} last={index === items.length - 1} />}
    />
  );
}

function ControlRow({ control, first, last }: { control: Control; first: boolean; last: boolean }) {
  const { tokens } = useTheme();
  const radius = tokens.radius.card / 2;
  const fill = control.tint === "default" ? tokens.colors.default : tokens.colors[control.tint];
  const glyph = control.tint === "default" ? tokens.colors.defaultForeground : tokens.colors[`${control.tint}Foreground`];
  const maskedCorners: Corner[] | undefined =
    first && last
      ? ["topLeft", "topRight", "bottomLeft", "bottomRight"]
      : first
        ? ["topLeft", "topRight"]
        : last
          ? ["bottomLeft", "bottomRight"]
          : undefined;
  return (
    <ReorderableList.Item>
      <View
        layout={{
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "stretch",
          height: ROW_HEIGHT,
          paddingLeft: tokens.spacing.md,
          gap: tokens.spacing.md,
        }}
        style={{
          background: tokens.colors.surface,
          cornerRadius: first || last ? radius : 0,
          cornerCurve: "continuous",
          ...(maskedCorners ? { maskedCorners } : {}),
        }}
      >
        {hasIcon(control.symbol) ? (
          <View
            layout={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}
            style={{ background: fill, cornerRadius: 7, cornerCurve: "continuous" }}
          >
            <Icon symbol={control.symbol} size={16} color={glyph} />
          </View>
        ) : null}
        <View
          layout={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "stretch",
          }}
        >
          <Text {...textStyle(tokens, "body")} layout={{ flex: 1 }} numberOfLines={1}>
            {control.label}
          </Text>
          <ReorderableList.Handle />
          {last ? null : (
            <View
              layout={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 0.5 }}
              style={{ background: tokens.colors.separator }}
            />
          )}
        </View>
      </View>
    </ReorderableList.Item>
  );
}
