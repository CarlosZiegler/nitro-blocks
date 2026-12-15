import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  ToggleButton,
  toggleButtonGroupPrimitive,
  type ToggleButtonSize,
  type ToggleButtonVariant,
} from "nitro-blocks/toggle-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    formatting: "Text style: {styles}",
    example: "Example",
    exampleHint: "A formatting toolbar: a group with multiple selection. Each icon-only item keeps its spoken name.",
    textStyle: "Text style",
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    strikethrough: "Strikethrough",
    variants: "Variants",
    default: "Default",
    outline: "Outline",
    glassLabel: "Glass",
    favorite: "Favorite",
    sizes: "Sizes",
    small: "Small",
    medium: "Medium",
    large: "Large",
    single: "Single selection",
    singleHint: "One item stays pressed: pressing it again keeps the choice.",
    alignment: "Alignment",
    left: "Align left",
    center: "Align center",
    right: "Align right",
    justify: "Justify",
    states: "States",
    disabled: "Unavailable",
    controlled: "Controlled",
    controlledHint: "The owner holds the value; the readout updates with every accepted change.",
    notifications: "Notifications",
    readout: "Notifications {state}, filters: {filters}",
    on: "on",
    off: "off",
    filters: "Filters",
    photos: "Photos",
    videos: "Videos",
    documents: "Documents",
    none: "none",
    glass: "Liquid Glass",
    glassHint: "Glass items over media take the accent tint when pressed.",
    playback: "Playback",
    shuffle: "Shuffle",
    repeat: "Repeat",
    lyrics: "Lyrics",
    controller: "Controller",
    controllerHint: "The agent and the app change the group through its controller.",
    toggleItalic: "Toggle italic",
    selectBoldUnderline: "Bold and underline",
  },
});

const variants: { variant: ToggleButtonVariant; key: "default" | "outline" | "glassLabel" }[] = [
  { variant: "default", key: "default" },
  { variant: "outline", key: "outline" },
  { variant: "glass", key: "glassLabel" },
];
const sizes: { size: ToggleButtonSize; key: "small" | "medium" | "large" }[] = [
  { size: "sm", key: "small" },
  { size: "md", key: "medium" },
  { size: "lg", key: "large" },
];

export default function ToggleButtonDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [notifications, setNotifications] = useState(true);
  const [filters, setFilters] = useState<readonly string[]>(["photos"]);
  const [formatting, setFormatting] = useState<readonly string[]>(["bold"]);
  const formattingLabels: Record<string, string> = {
    bold: t.bold,
    italic: t.italic,
    underline: t.underline,
    strikethrough: t.strikethrough,
  };
  const filterLabels: Record<string, string> = {
    photos: t.photos,
    videos: t.videos,
    documents: t.documents,
  };
  const [api] = useState(toggleButtonGroupPrimitive.createApi);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <DemoRow>
          <ToggleButton.Group label={t.textStyle} selectionMode="multiple" defaultValue={["bold"]} onValueChange={setFormatting} agentId="text-style" api={api}>
            <ToggleButton.Root value="bold" label={t.bold} icon="bold" iconOnly />
            <ToggleButton.Root value="italic" label={t.italic} icon="italic" iconOnly />
            <ToggleButton.Root value="underline" label={t.underline} icon="underline" iconOnly />
            <ToggleButton.Root value="strikethrough" label={t.strikethrough} icon="strikethrough" iconOnly />
          </ToggleButton.Group>
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.variants}>
        {variants.map(({ variant, key }) => (
          <DemoRow key={variant}>
            <ToggleButton.Root label={t[key]} variant={variant} />
            <ToggleButton.Root label={t.favorite} icon="star.fill" variant={variant} defaultPressed />
          </DemoRow>
        ))}
      </DemoSection>

      <DemoSection title={t.sizes}>
        <DemoRow>
          {sizes.map(({ size, key }) => (
            <ToggleButton.Root key={size} label={t[key]} size={size} defaultPressed={size === "md"} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.single} description={t.singleHint}>
        <ToggleButton.Group label={t.alignment} defaultValue={["left"]} disallowEmptySelection variant="outline">
          <ToggleButton.Root value="left" label={t.left} icon="text.alignleft" iconOnly />
          <ToggleButton.Root value="center" label={t.center} icon="text.aligncenter" iconOnly />
          <ToggleButton.Root value="right" label={t.right} icon="text.alignright" iconOnly />
          <ToggleButton.Root value="justify" label={t.justify} icon="text.justify" iconOnly disabled />
        </ToggleButton.Group>
      </DemoSection>

      <DemoSection title={t.states}>
        <DemoRow>
          <ToggleButton.Root label={t.disabled} disabled />
          <ToggleButton.Root label={t.disabled} defaultPressed disabled />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.glass} description={t.glassHint} backdrop>
        <ToggleButton.Group label={t.playback} selectionMode="multiple" defaultValue={["shuffle"]} variant="glass">
          <ToggleButton.Root value="shuffle" label={t.shuffle} icon="shuffle" iconOnly />
          <ToggleButton.Root value="repeat" label={t.repeat} icon="repeat" iconOnly />
          <ToggleButton.Root value="lyrics" label={t.lyrics} icon="quote.bubble" />
        </ToggleButton.Group>
      </DemoSection>

      <DemoSection title={t.controlled} description={t.controlledHint}>
        <DemoRow>
          <ToggleButton.Root
            label={t.notifications}
            icon={notifications ? "bell.fill" : "bell.slash"}
            pressed={notifications}
            onPressedChange={setNotifications}
          />
        </DemoRow>
        <ToggleButton.Group
          label={t.filters}
          selectionMode="multiple"
          value={filters}
          onValueChange={setFilters}
          size="sm"
        >
          <ToggleButton.Root value="photos" label={t.photos} icon="photo" />
          <ToggleButton.Root value="videos" label={t.videos} icon="video" />
          <ToggleButton.Root value="documents" label={t.documents} icon="doc" />
        </ToggleButton.Group>
        <Text {...readout}>
          {format(t.readout, {
            state: notifications ? t.on : t.off,
            filters: filters.length ? filters.map((key) => filterLabels[key]).join(", ") : t.none,
          })}
        </Text>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <DemoRow>
          <Button.Root label={t.toggleItalic} variant="outline" size="sm" onPress={() => void api.current?.toggle("italic")} />
          <Button.Root
            label={t.selectBoldUnderline}
            variant="outline"
            size="sm"
            onPress={() => void api.current?.select(["bold", "underline"])}
          />
        </DemoRow>
        <Text {...readout}>
          {format(t.formatting, {
            styles: formatting.length ? formatting.map((key) => formattingLabels[key]).join(", ") : t.none,
          })}
        </Text>
      </DemoSection>
    </DemoPage>
  );
}
