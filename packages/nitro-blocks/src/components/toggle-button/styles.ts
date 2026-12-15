import { textStyle } from "../../theme/type-style";
import type { PartStyles, StyleContext } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import { buttonMetrics, type ActionPalette } from "../button/styles";
import type { SurfaceMaterial } from "../pressable-feedback/press-surface";
import type { ToggleButtonGroupState, ToggleButtonState } from "./primitive";

export type ToggleButtonPart = "root" | "icon" | "label";
export type ToggleButtonVariant = "default" | "outline" | "glass";
export type ToggleButtonSize = "sm" | "md" | "lg";
/** The toggle state plus whether the label is visible, so a resolver can draw a square. */
export type ToggleButtonStyleState = ToggleButtonState & { iconOnly: boolean };
export type ToggleButtonStyles = PartStyles<
  ToggleButtonPart,
  ToggleButtonVariant,
  ToggleButtonSize,
  ToggleButtonStyleState
>;
export type ToggleButtonStyleContext = StyleContext<
  ToggleButtonVariant,
  ToggleButtonSize,
  ToggleButtonStyleState
>;
export type ToggleButtonGroupStyles = PartStyles<
  "group",
  ToggleButtonVariant,
  ToggleButtonSize,
  ToggleButtonGroupState
>;
export const toggleButtonGroupStyles: ToggleButtonGroupStyles = {
  group: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
  }),
};

type Colors = ThemeTokens["colors"];

/** Pressed items take the accent; unpressed ones stay neutral. */
export function togglePalette(colors: Colors, variant: ToggleButtonVariant, pressed: boolean): ActionPalette {
  if (variant === "outline") {
    return pressed
      ? { fill: colors.accentSoft, foreground: colors.accentSoftForeground, border: colors.accent }
      : { fill: "transparent", foreground: colors.foreground, border: colors.border };
  }
  return pressed
    ? { fill: colors.accent, foreground: colors.accentForeground }
    : { fill: colors.default, foreground: variant === "glass" ? colors.foreground : colors.defaultForeground };
}

export function toggleMaterial(
  colors: Colors,
  variant: ToggleButtonVariant,
  pressed: boolean,
): SurfaceMaterial | undefined {
  if (variant !== "glass") return undefined;
  const { fill } = togglePalette(colors, variant, pressed);
  return { tint: pressed ? colors.accent : undefined, fallback: { background: fill } };
}

export const toggleButtonStyles: ToggleButtonStyles = {
  root: ({ tokens, variant, size, state }) => {
    const height = tokens.control[size];
    const { padding, gap } = buttonMetrics(tokens, size);
    const { fill, border } = togglePalette(tokens.colors, variant, state.pressed);
    return {
      layout: {
        minHeight: height,
        minWidth: height,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: state.iconOnly ? 0 : padding,
        gap,
        borderWidth: border ? 1 : 0,
      },
      style: {
        background: fill,
        borderColor: border,
        cornerRadius: Math.min(tokens.radius.pill, height / 2),
        cornerCurve: "continuous",
        opacity: state.disabled ? tokens.opacity.disabled : 1,
      },
    };
  },
  icon: ({ tokens, variant, size, state }) => ({
    layout: { alignItems: "center", justifyContent: "center" },
    text: {
      color: togglePalette(tokens.colors, variant, state.pressed).foreground,
      fontSize: buttonMetrics(tokens, size).icon,
    },
  }),
  label: ({ tokens, variant, size, state }) => {
    return {
      text: {
        ...textStyle(tokens, buttonMetrics(tokens, size).text, togglePalette(tokens.colors, variant, state.pressed).foreground, "semibold"),
        numberOfLines: 1,
      },
    };
  },
};
