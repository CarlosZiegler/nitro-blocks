import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import type { ActionSource } from "nitro-blocks/core";
import {
  IconButton,
  iconButtonPrimitive,
  type IconButtonSize,
  type IconButtonVariant,
} from "nitro-blocks/icon-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "A note toolbar: share and duplicate stay quiet, delete uses the danger variant.",
    shareNote: "Share note",
    duplicateNote: "Duplicate note",
    deleteNote: "Delete note",
    variants: "Variants",
    variantsHint: "Every icon button has a spoken name. The glyph is decorative.",
    add: "Add",
    share: "Share",
    more: "More",
    edit: "Edit",
    delete: "Delete",
    sizes: "Sizes",
    sizesHint: "Circle and rounded shapes in three sizes. Small buttons keep a 44 pt touch area around a smaller circle.",
    filters: "Filters",
    states: "States",
    favorite: "Add to favorites",
    unfavorite: "Remove from favorites",
    refresh: "Refresh",
    refreshing: "Refreshing",
    archive: "Archive",
    refreshed: "Refreshed {count} times",
    glass: "Liquid Glass",
    glassHint: "Glass icon buttons belong over media and maps.",
    play: "Play",
    like: "Like",
    controller: "Controller",
    controllerHint: "Touch, the agent and the app press through one controller.",
    remove: "Remove item",
    removePrompt: "Remove this item?",
    cancel: "Cancel",
    pressFromApp: "Press from the app",
    presses: "Presses: {list}",
    none: "none yet",
    user: "Touch",
    agent: "Agent",
    api: "App",
  },
});

type Strings = (typeof strings)["en"];

const variants: { variant: IconButtonVariant; icon: string; key: keyof Strings }[] = [
  { variant: "primary", icon: "plus", key: "add" },
  { variant: "secondary", icon: "square.and.arrow.up", key: "share" },
  { variant: "tertiary", icon: "ellipsis", key: "more" },
  { variant: "ghost", icon: "pencil", key: "edit" },
  { variant: "danger", icon: "trash", key: "delete" },
];
const sizes: IconButtonSize[] = ["sm", "md", "lg"];

export default function IconButtonDemo() {
  const t = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [favorite, setFavorite] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const [api] = useState(iconButtonPrimitive.createApi);
  const [sources, setSources] = useState<ActionSource[]>([]);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <DemoRow>
          <IconButton.Root label={t.shareNote} icon="square.and.arrow.up" variant="tertiary" onPress={echo(t.shareNote)} />
          <IconButton.Root label={t.duplicateNote} icon="plus.square.on.square" variant="tertiary" onPress={echo(t.duplicateNote)} />
          <IconButton.Root label={t.deleteNote} icon="trash" variant="danger" onPress={echo(t.deleteNote)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.variants} description={t.variantsHint}>
        <DemoRow>
          {variants.map(({ variant, icon, key }) => (
            <IconButton.Root key={variant} label={t[key]} icon={icon} variant={variant} onPress={echo(t[key])} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.sizes} description={t.sizesHint}>
        <DemoRow>
          {sizes.map((size) => (
            <IconButton.Root key={size} label={t.add} icon="plus" size={size} variant="secondary" onPress={echo(t.add)} />
          ))}
          {sizes.map((size) => (
            <IconButton.Root
              key={`rounded-${size}`}
              label={t.filters}
              icon="line.3.horizontal.decrease"
              size={size}
              shape="rounded"
              onPress={echo(t.filters)}
            />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.states}>
        <DemoRow>
          <IconButton.Root
            label={favorite ? t.unfavorite : t.favorite}
            icon={favorite ? "star.fill" : "star"}
            variant={favorite ? "secondary" : "tertiary"}
            onPress={() => setFavorite((value) => !value)}
          />
          <IconButton.Root
            label={t.refresh}
            busyLabel={t.refreshing}
            icon="arrow.clockwise"
            onPress={async () => {
              await new Promise<void>((resolve) => setTimeout(resolve, 2500));
              setRefreshes((count) => count + 1);
            }}
          />
          <IconButton.Root label={t.refresh} busyLabel={t.refreshing} icon="arrow.clockwise" variant="primary" busy onPress={echo(t.refresh)} />
          <IconButton.Root label={t.archive} icon="archivebox" disabled onPress={echo(t.archive)} />
        </DemoRow>
        <Text {...readout}>{format(t.refreshed, { count: refreshes })}</Text>
      </DemoSection>

      <DemoSection title={t.glass} description={t.glassHint} backdrop>
        <DemoRow>
          <IconButton.Root label={t.play} icon="play.fill" variant="glass" size="lg" onPress={echo(t.play)} />
          <IconButton.Root label={t.like} icon="heart" variant="glass" onPress={echo(t.like)} />
          <IconButton.Root label={t.more} icon="ellipsis" variant="glass" size="sm" onPress={echo(t.more)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <DemoRow>
          <IconButton.Root
            label={t.remove}
            icon="minus.circle"
            variant="danger"
            agentId="remove"
            api={api}
            confirm={{ message: t.removePrompt, approveLabel: t.remove, cancelLabel: t.cancel }}
            onPress={(details) => setSources((list) => [...list, details.source].slice(-4))}
          />
          <Button.Root label={t.pressFromApp} variant="outline" size="sm" onPress={() => void api.current?.press("api")} />
        </DemoRow>
        <Text {...readout}>{format(t.presses, { list: sources.length ? sources.map((source) => t[source]).join(", ") : t.none })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
