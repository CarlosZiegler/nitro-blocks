import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button, buttonPrimitive, type ButtonSize, type ButtonVariant } from "nitro-blocks/button";
import type { ActionSource } from "nitro-blocks/core";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, formatPlural, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "A cart footer: Check out is the one primary action, Keep shopping sits beside it.",
    keepShopping: "Keep shopping",
    checkOut: "Check out",
    variants: "Variants",
    variantsHint: "Variants name intent. Primary is the one main action on a screen.",
    primary: "Primary",
    secondary: "Secondary",
    tertiary: "Tertiary",
    outline: "Outline",
    ghost: "Ghost",
    danger: "Delete",
    dangerSoft: "Remove",
    sizes: "Sizes",
    small: "Small",
    medium: "Medium",
    large: "Large",
    composition: "Composition",
    compositionHint: "Leading and trailing SF Symbols. Full width stretches across the column.",
    newNote: "New note",
    next: "Next",
    share: "Share",
    continue: "Continue",
    states: "States",
    statesHint: "A press that returns a promise keeps the button busy with the same label.",
    save: "Save",
    saving: "Saving",
    upload: "Upload",
    uploading: "Uploading",
    disabled: "Unavailable",
    savedZero: "Saved 0 times",
    savedOne: "Saved once",
    savedOther: "Saved {count} times",
    glass: "Liquid Glass",
    glassHint: "Glass buttons float over media. With glass off they draw their solid equivalent.",
    play: "Play",
    shuffle: "Shuffle",
    controller: "Controller",
    controllerHint: "The agent and the app press through the same controller as touch.",
    order: "Order",
    pressFromApp: "Press from the app",
    presses: "Presses: {list}",
    none: "none yet",
    user: "Touch",
    agent: "Agent",
    api: "App",
  },
});

const variants: { variant: ButtonVariant; key: keyof (typeof strings)["en"] }[] = [
  { variant: "primary", key: "primary" },
  { variant: "secondary", key: "secondary" },
  { variant: "tertiary", key: "tertiary" },
  { variant: "outline", key: "outline" },
  { variant: "ghost", key: "ghost" },
  { variant: "danger", key: "danger" },
  { variant: "danger-soft", key: "dangerSoft" },
];

const sizes: { size: ButtonSize; key: "small" | "medium" | "large" }[] = [
  { size: "sm", key: "small" },
  { size: "md", key: "medium" },
  { size: "lg", key: "large" },
];

const wait = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

export default function ButtonDemo() {
  const t = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [saves, setSaves] = useState(0);
  const [api] = useState(buttonPrimitive.createApi);
  const [sources, setSources] = useState<ActionSource[]>([]);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <DemoRow>
          <Button.Root label={t.keepShopping} variant="secondary" onPress={echo(t.keepShopping)} />
          <Button.Root label={t.checkOut} icon="cart.fill" onPress={echo(t.checkOut)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.variants} description={t.variantsHint}>
        <DemoRow>
          {variants.map(({ variant, key }) => (
            <Button.Root key={variant} label={t[key]} variant={variant} onPress={echo(t[key])} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.sizes}>
        <DemoRow>
          {sizes.map(({ size, key }) => (
            <Button.Root key={size} label={t[key]} size={size} variant="secondary" onPress={echo(t[key])} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.composition} description={t.compositionHint}>
        <DemoRow>
          <Button.Root label={t.newNote} icon="square.and.pencil" onPress={echo(t.newNote)} />
          <Button.Root label={t.next} trailingIcon="chevron.right" variant="tertiary" onPress={echo(t.next)} />
          <Button.Root label={t.share} icon="square.and.arrow.up" variant="outline" size="sm" onPress={echo(t.share)} />
        </DemoRow>
        <Button.Root label={t.continue} size="lg" fullWidth onPress={echo(t.continue)} />
      </DemoSection>

      <DemoSection title={t.states} description={t.statesHint}>
        <View layout={{ gap: tokens.spacing.sm }}>
          <DemoRow>
            <Button.Root
              label={t.save}
              busyLabel={t.saving}
              onPress={async () => {
                await wait(2);
                setSaves((count) => count + 1);
              }}
            />
            <Button.Root label={t.upload} busyLabel={t.uploading} icon="icloud.and.arrow.up" variant="secondary" busy onPress={echo(t.upload)} />
            <Button.Root label={t.disabled} variant="tertiary" disabled onPress={echo(t.disabled)} />
          </DemoRow>
          <Text {...readout}>
            {formatPlural({ zero: t.savedZero, one: t.savedOne, other: t.savedOther }, saves)}
          </Text>
        </View>
      </DemoSection>

      <DemoSection title={t.glass} description={t.glassHint} backdrop>
        <DemoRow>
          <Button.Root label={t.play} icon="play.fill" variant="glass-prominent" onPress={echo(t.play)} />
          <Button.Root label={t.shuffle} icon="shuffle" variant="glass" onPress={echo(t.shuffle)} />
        </DemoRow>
        <DemoRow>
          <Button.Root label={t.play} variant="glass-prominent" size="sm" onPress={echo(t.play)} />
          <Button.Root label={t.shuffle} variant="glass" size="lg" onPress={echo(t.shuffle)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <View layout={{ gap: tokens.spacing.sm }}>
          <DemoRow>
            <Button.Root
              label={t.order}
              agentId="order"
              api={api}
              onPress={(details) => setSources((list) => [...list, details.source].slice(-4))}
            />
            <Button.Root label={t.pressFromApp} variant="outline" onPress={() => void api.current?.press("api")} />
          </DemoRow>
          <Text {...readout}>{format(t.presses, { list: sources.length ? sources.map((source) => t[source]).join(", ") : t.none })}</Text>
        </View>
      </DemoSection>
    </DemoPage>
  );
}
