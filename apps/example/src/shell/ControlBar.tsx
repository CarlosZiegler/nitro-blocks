import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { useStableCallback } from "nitro-blocks/core";
import { Icon } from "nitro-blocks/icon";
import { MaterialGroup, MaterialView } from "nitro-blocks/material";
import { Semantics } from "nitro-blocks/semantics";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { settings } from "../settings";
import { useKeyboardCover } from "./keyboard";

/**
 * Space to reserve under the last section of a demo page so the floating Light / Glass pills
 * and the catalog tab bar never cover content. Covers the pill height (44) + its bottom gap
 * from `insets.bottom` + a visual buffer, and leaves room for the scroll indicator to stop above
 * the pills.
 */
export const CONTROL_BAR_CLEARANCE = 120;
/** The height of the floating pills. */
export const CONTROL_BAR_HEIGHT = 44;

const strings = defineStrings({
  en: {
    dark: "Dark",
    light: "Light",
    themeHint: "Switches the example between light and dark.",
    glass: "Glass",
    glassOn: "On",
    glassOff: "Off",
    glassHint: "Turns Liquid Glass on or off. Off shows the opaque fallback.",
    glassHintReduceTransparency: "Sets your Liquid Glass preference. Reduce Transparency is on, so surfaces stay opaque.",
  },
});

/** Floating theme and material switches shown on every component screen. */
export function ControlBar() {
  const t = useStrings(strings);
  const { tokens, scheme, reducedTransparency, glass } = useTheme();
  const insets = useSafeAreaInsets();
  const editing = useKeyboardCover() > 0;
  const toggleGlass = useStableCallback(() => settings.setGlass(!glass));
  const toggleScheme = useStableCallback(() => settings.toggleScheme(scheme));
  const color = tokens.colors.foreground;
  const pill = {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.spacing.xs,
    // Grows with Dynamic Type instead of clipping its label.
    minHeight: CONTROL_BAR_HEIGHT,
    paddingVertical: tokens.spacing.xs,
    paddingHorizontal: tokens.spacing.lg,
  } as const;

  // The keyboard would cover the bar and the field it serves; theme switches can wait.
  if (editing) return null;

  return (
    <View
      layout={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: insets.bottom + tokens.spacing.sm,
        alignItems: "center",
      }}
      isUserInteractionEnabled
    >
      <MaterialGroup spacing={12} layout={{ flexDirection: "row", gap: tokens.spacing.sm }}>
        <Semantics
          role="button"
          label={scheme === "dark" ? t.light : t.dark}
          hint={t.themeHint}
          onActivate={toggleScheme}
        >
          <MaterialView interactive layout={pill} style={{ cornerRadius: 22 }}>
            <Icon
              symbol={scheme === "dark" ? "sun.max.fill" : "moon.fill"}
              size={17}
              color={color}
            />
            <Text {...textStyle(tokens, "subheadline", color)} fontWeight="semibold">
              {scheme === "dark" ? t.light : t.dark}
            </Text>
          </MaterialView>
        </Semantics>
        <Semantics
          role="switch"
          label={t.glass}
          checked={glass ? "checked" : "unchecked"}
          hint={reducedTransparency ? t.glassHintReduceTransparency : t.glassHint}
          onActivate={toggleGlass}
        >
          <MaterialView interactive layout={pill} style={{ cornerRadius: 22 }}>
            <Icon symbol={glass ? "drop.fill" : "drop"} size={17} color={color} />
            <Text {...textStyle(tokens, "subheadline", color)} fontWeight="semibold">
              {`${t.glass} ${glass ? t.glassOn : t.glassOff}`}
            </Text>
          </MaterialView>
        </Semantics>
      </MaterialGroup>
    </View>
  );
}
