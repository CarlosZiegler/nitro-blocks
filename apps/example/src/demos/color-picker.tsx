import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  ColorPicker,
  colorPickerPrimitive,
  type ColorSwatch,
} from "nitro-blocks/color-picker";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "A brand accent: the native UIColorWell on iOS with named preset swatches.",
    brandAccent: "Brand accent",
    brandHint: "Tap the well for full spectrum or pick a preset",
    transparencyTitle: "Transparency",
    transparencyDescription: "With supportsAlpha, swatches and the well take #RRGGBBAA colors.",
    translucentLabel: "Overlay tint (alpha)",
    translucentHint: "Supports #RRGGBBAA hex colors with transparency",
    sizesTitle: "Sizes",
    smallLabel: "Small swatches",
    largeLabel: "Large swatches",
    statesTitle: "States",
    statesDescription: "A disabled picker, and one disabled swatch.",
    lockedLabel: "Locked theme color",
    controlledTitle: "Controlled",
    controlledLabel: "Tag highlight",
    readout: "Selected hex: {value}",
    controllerTitle: "Controller",
    controllerLabel: "Marker ink",
    setForest: "Set Forest",
    setCobalt: "Set Cobalt",
    ocean: "Ocean",
    forest: "Forest",
    amber: "Amber",
    crimson: "Crimson",
    cobalt: "Cobalt",
    violet: "Violet",
    slate: "Slate",
    lockedCobalt: "Cobalt (locked)",
  },
});

export default function ColorPickerDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [controlled, setControlled] = useState("#0054C6");
  const api = useMemo(() => colorPickerPrimitive.createApi(), []);

  const palette: readonly ColorSwatch[] = useMemo(
    () => [
      { value: "#0054C6", label: s.ocean },
      { value: "#15803D", label: s.forest },
      { value: "#B45309", label: s.amber },
      { value: "#B91C1C", label: s.crimson },
      { value: "#2563EB", label: s.cobalt },
      { value: "#7C3AED", label: s.violet },
      { value: "#475569", label: s.slate },
    ],
    [s],
  );

  const alphaSwatches: readonly ColorSwatch[] = useMemo(
    () => [
      { value: "#0054C6CC", label: s.ocean },
      { value: "#15803D99", label: s.forest },
      { value: "#2563EB80", label: s.cobalt },
      { value: "#7C3AED66", label: s.violet },
    ],
    [s],
  );

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <ColorPicker.Root
          label={s.brandAccent}
          hint={s.brandHint}
          variant="outlined"
          defaultValue="#0054C6"
          swatches={palette}
        />
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.md }}>
          <ColorPicker.Root
            label={s.smallLabel}
            size="sm"
            defaultValue="#15803D"
            swatches={palette.slice(0, 5)}
          />
          <ColorPicker.Root
            label={s.largeLabel}
            size="lg"
            defaultValue="#2563EB"
            swatches={palette.slice(0, 5)}
          />
        </View>
      </DemoSection>

      <DemoSection title={s.transparencyTitle} description={s.transparencyDescription}>
        <ColorPicker.Root
          label={s.translucentLabel}
          hint={s.translucentHint}
          variant="outlined"
          supportsAlpha
          defaultValue="#0054C6CC"
          swatches={alphaSwatches}
        />
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <ColorPicker.Root
          label={s.lockedLabel}
          defaultValue="#0054C6"
          disabled
          swatches={[
            { value: "#0054C6", label: s.ocean },
            { value: "#2563EB", label: s.lockedCobalt, disabled: true },
          ]}
        />
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <ColorPicker.Root
          label={s.controlledLabel}
          value={controlled}
          onValueChange={setControlled}
          swatches={palette}
        />
        <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm }}>
          <View
            layout={{ width: 20, height: 20, borderWidth: 1 }}
            style={{
              background: controlled,
              borderColor: tokens.colors.border,
              cornerRadius: tokens.radius.xs,
            }}
          />
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(s.readout, { value: controlled })}
          </Text>
        </View>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <ColorPicker.Root
          label={s.controllerLabel}
          defaultValue="#0054C6"
          swatches={palette.slice(0, 5)}
          api={api}
        />
        <DemoRow>
          <Button.Root
            label={s.setForest}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setColor("#15803D", "api");
            }}
          />
          <Button.Root
            label={s.setCobalt}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setColor("#2563EB", "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
