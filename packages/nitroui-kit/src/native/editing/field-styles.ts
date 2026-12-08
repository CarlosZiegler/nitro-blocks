import { Platform } from "nitro-ui-core";
import { minTouchTarget } from "../semantics/touch-target";
import type { NativePartStyle, StyleContext } from "../../parts";
import { textStyle } from "../../theme";

export type FieldVariant = "outline" | "filled";
export type FieldSize = "sm" | "md" | "lg";
export type FieldState = { disabled: boolean; invalid: boolean; focused: boolean };
export type LineState = FieldState & { empty: boolean };

export function fieldGlassInteraction(disabled: boolean) {
  return { interactive: !disabled, isUserInteractionEnabled: !disabled };
}

export function fieldChrome({ tokens, variant, size, state }: StyleContext<FieldVariant, FieldSize, FieldState>): NativePartStyle {
  const { colors, spacing, radius, control, opacity } = tokens;
  return {
    layout: {
      minHeight: Math.max(minTouchTarget(Platform.OS), control[size]),
      paddingHorizontal: spacing.md,
      // Reserve the outline in both variants so focus never moves the editor.
      borderWidth: 1,
    },
    style: {
      background: variant === "filled" ? colors.surfaceSecondary : colors.fieldBackground,
      borderColor: state.invalid ? colors.danger : state.focused ? colors.focus :
        variant === "outline" ? colors.fieldBorder : "transparent",
      cornerRadius: radius.field,
      cornerCurve: "continuous",
      opacity: state.disabled ? opacity.disabled : 1,
    },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", colors.fieldForeground),
  };
}

export function fieldRow(context: StyleContext<FieldVariant, FieldSize, FieldState>): NativePartStyle {
  const { layout, ...appearance } = fieldChrome(context);
  return {
    ...appearance,
    layout: {
      ...layout, paddingHorizontal: 0, flexDirection: "row", alignItems: "center",
    },
  };
}

export const fieldStack = ({ tokens }: Pick<StyleContext<FieldVariant, FieldSize, FieldState>, "tokens">): NativePartStyle => ({
  layout: { gap: tokens.spacing.xs },
});

export function labelStyle({ tokens, state }: { tokens: StyleContext<FieldVariant, FieldSize, FieldState>["tokens"]; state: { disabled: boolean; invalid: boolean } }): NativePartStyle {
  return {
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "subheadline", state.invalid ? tokens.colors.danger : tokens.colors.foreground), fontWeight: "semibold" },
  };
}

export function descriptionStyle({ tokens, state }: { tokens: StyleContext<FieldVariant, FieldSize, FieldState>["tokens"]; state: { disabled: boolean } }): NativePartStyle {
  return {
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  };
}

export function errorStyle({ tokens }: Pick<StyleContext<FieldVariant, FieldSize, FieldState>, "tokens">): NativePartStyle {
  return { text: textStyle(tokens, "footnote", tokens.colors.danger) };
}
