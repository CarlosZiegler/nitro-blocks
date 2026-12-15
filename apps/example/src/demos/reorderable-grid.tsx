import { useMemo, useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Icon } from "nitro-blocks/icon";
import { ReorderableGrid, reorderableGridPrimitive } from "nitro-blocks/reorderable-grid";
import type { ReorderLabels, ReorderMove } from "nitro-blocks/reorderable-list";
import { textStyle, useTheme, type IntentColor } from "nitro-blocks/theme";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A home screen of shortcuts a person arranges, with Edit to start and Done to finish.",
    note: "Touch and hold a shortcut to arrange. Drag it to another row; hold it near the bottom edge to scroll.",
    editing: "Drag shortcuts into place, then tap Done.",
    edit: "Edit",
    done: "Done",
    opened: "Opened {name}",
    grid: "Shortcuts",
    moveBack: "Move back",
    moveForward: "Move forward",
    moveToStart: "Move to the first place",
    moveToEnd: "Move to the last place",
    position: "{name}, place {position} of {total}",
    hint: "Opens the shortcut",
  },
});

type Shortcut = { key: string; label: string; symbol: string; tint: IntentColor | "default" };

const shortcuts: readonly Omit<Shortcut, "key">[] = [
  { label: "Messages", symbol: "message.fill", tint: "success" },
  { label: "Calendar", symbol: "calendar", tint: "danger" },
  { label: "Photos", symbol: "photo.on.rectangle", tint: "warning" },
  { label: "Camera", symbol: "camera.fill", tint: "default" },
  { label: "Weather", symbol: "cloud.sun.fill", tint: "accent" },
  { label: "Clock", symbol: "clock.fill", tint: "default" },
  { label: "Maps", symbol: "map.fill", tint: "success" },
  { label: "Notes", symbol: "note.text", tint: "warning" },
  { label: "Reminders", symbol: "checklist", tint: "accent" },
  { label: "Music", symbol: "music.note", tint: "danger" },
  { label: "Podcasts", symbol: "mic.fill", tint: "accent" },
  { label: "Books", symbol: "book.fill", tint: "warning" },
  { label: "Wallet", symbol: "wallet.pass.fill", tint: "default" },
  { label: "Health", symbol: "heart.fill", tint: "danger" },
  { label: "Fitness", symbol: "figure.run", tint: "success" },
  { label: "Files", symbol: "folder.fill", tint: "accent" },
  { label: "Mail", symbol: "envelope.fill", tint: "accent" },
  { label: "Phone", symbol: "phone.fill", tint: "success" },
  { label: "Contacts", symbol: "person.crop.circle.fill", tint: "default" },
  { label: "Translate", symbol: "character.bubble.fill", tint: "accent" },
  { label: "Stocks", symbol: "chart.line.uptrend.xyaxis", tint: "default" },
  { label: "Home", symbol: "house.fill", tint: "warning" },
  { label: "Measure", symbol: "ruler.fill", tint: "default" },
  { label: "Compass", symbol: "location.north.line.fill", tint: "danger" },
  { label: "Voice Memos", symbol: "waveform", tint: "danger" },
  { label: "Calculator", symbol: "plusminus", tint: "default" },
  { label: "Shortcuts", symbol: "square.stack.3d.up.fill", tint: "accent" },
  { label: "Watch", symbol: "applewatch", tint: "default" },
  { label: "Journal", symbol: "book.closed.fill", tint: "warning" },
  { label: "Freeform", symbol: "scribble.variable", tint: "accent" },
  { label: "Tips", symbol: "lightbulb.fill", tint: "warning" },
  { label: "Settings", symbol: "gearshape.fill", tint: "default" },
  { label: "Passwords", symbol: "key.fill", tint: "success" },
  { label: "Magnifier", symbol: "plus.magnifyingglass", tint: "default" },
  { label: "Games", symbol: "gamecontroller.fill", tint: "danger" },
  { label: "News", symbol: "newspaper.fill", tint: "danger" },
  { label: "TV", symbol: "tv.fill", tint: "default" },
  { label: "Find", symbol: "location.circle.fill", tint: "success" },
  { label: "Preview", symbol: "doc.richtext.fill", tint: "accent" },
  { label: "Store", symbol: "bag.fill", tint: "accent" },
];

const items: readonly Shortcut[] = shortcuts.map((shortcut, index) => ({ ...shortcut, key: `shortcut-${index}` }));

// The arrangement outlives the screen while the app runs, like a saved home screen would.
let savedOrder: readonly string[] | undefined;

export default function HomeScreenDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<readonly string[]>(() => savedOrder ?? items.map((item) => item.key));
  const [editing, setEditing] = useState(false);
  const [opened, setOpened] = useState<string>();
  const [api] = useState(() => reorderableGridPrimitive.createApi());
  const labels = useMemo<ReorderLabels>(
    () => ({
      movePrevious: t.moveBack,
      moveNext: t.moveForward,
      moveToStart: t.moveToStart,
      moveToEnd: t.moveToEnd,
      position: (name, position, total) => format(t.position, { name, position, total }),
    }),
    [t],
  );
  const apply = (move: ReorderMove) => {
    savedOrder = move.order;
    setOrder(move.order);
  };

  const header = (
    <View layout={{ gap: tokens.spacing.xxxl, paddingBottom: tokens.spacing.xl }}>
      <DemoIntro />
      <DemoSection title={t.example} description={t.exampleNote}>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)} layout={{ flex: 1 }}>
            {editing ? t.editing : opened ? format(t.opened, { name: opened }) : t.note}
          </Text>
          <Button.Root
            label={editing ? t.done : t.edit}
            variant={editing ? "primary" : "secondary"}
            size="sm"
            onPress={() => {
              if (editing) api.current?.exitEditMode();
              else api.current?.enterEditMode();
            }}
          />
        </View>
      </DemoSection>
    </View>
  );

  return (
    <ReorderableGrid.Root
      items={items}
      order={order}
      label={t.grid}
      labels={labels}
      api={api}
      columns={4}
      itemHeight={96}
      spacing={tokens.spacing.sm}
      editing={editing}
      onEditingChange={(next) => setEditing(next)}
      onReorderRequest={apply}
      header={header}
      contentPadding={{
        top: insets.top + tokens.spacing.lg,
        left: tokens.spacing.gutter,
        right: tokens.spacing.gutter,
        bottom: insets.bottom + CONTROL_BAR_CLEARANCE,
      }}
      renderItem={(item, { editing: arranging }) => (
        <ShortcutTile shortcut={item} onOpen={arranging ? undefined : () => setOpened(item.label)} hint={t.hint} />
      )}
    />
  );
}

function ShortcutTile({ shortcut, onOpen, hint }: { shortcut: Shortcut; onOpen?: () => void; hint: string }) {
  const { tokens } = useTheme();
  const fill = shortcut.tint === "default" ? tokens.colors.default : tokens.colors[shortcut.tint];
  const glyph =
    shortcut.tint === "default" ? tokens.colors.defaultForeground : tokens.colors[`${shortcut.tint}Foreground`];
  return (
    <ReorderableGrid.Item onPress={onOpen} hint={onOpen ? hint : undefined} layout={{ flex: 1 }}>
      <View layout={{ flexGrow: 1, alignItems: "center", gap: tokens.spacing.xs, paddingTop: tokens.spacing.xs }}>
        <View
          layout={{ width: 60, height: 60, alignItems: "center", justifyContent: "center" }}
          style={{ background: fill, cornerRadius: 15, cornerCurve: "continuous" }}
        >
          <Icon symbol={shortcut.symbol} size={28} color={glyph} />
        </View>
        <Text {...textStyle(tokens, "caption1")} numberOfLines={1} textAlign="center" layout={{ alignSelf: "stretch" }}>
          {shortcut.label}
        </Text>
      </View>
    </ReorderableGrid.Item>
  );
}
