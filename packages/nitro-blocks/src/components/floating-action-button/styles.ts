import { textStyle } from "../../theme/type-style";
import type { PartStyles, StyleContext } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type { ActionPalette } from "../button/styles";
import type { SurfaceMaterial } from "../pressable-feedback/press-surface";
import type { FloatingActionButtonState } from "./primitive";

export type FloatingActionButtonPart = "root" | "icon" | "label" | "busyIndicator";
export type FloatingActionButtonVariant = "glass-prominent" | "glass" | "primary" | "secondary";
export type FloatingActionButtonSize = "sm" | "md" | "lg";
export type FloatingActionButtonStyles = PartStyles<
  FloatingActionButtonPart,
  FloatingActionButtonVariant,
  FloatingActionButtonSize,
  FloatingActionButtonState
>;
export type FloatingActionButtonStyleContext = StyleContext<
  FloatingActionButtonVariant,
  FloatingActionButtonSize,
  FloatingActionButtonState
>;

type Colors = ThemeTokens["colors"];

/** Diameter and glyph size. Every size is at least the 44 pt touch target. */
export const fabMetrics: Record<FloatingActionButtonSize, { side: number; glyph: number }> = {
  sm: { side: 48, glyph: 20 },
  md: { side: 56, glyph: 24 },
  lg: { side: 64, glyph: 28 },
};

export function fabPalette(colors: Colors, variant: FloatingActionButtonVariant): ActionPalette {
  if (variant === "glass") return { fill: colors.overlay, foreground: colors.overlayForeground, border: colors.border };
  if (variant === "secondary") return { fill: colors.accentSoft, foreground: colors.accentSoftForeground };
  return { fill: colors.accent, foreground: colors.accentForeground };
}

/** Glass variants float as Liquid Glass; `glass-prominent` takes the accent. */
export function fabMaterial(colors: Colors, variant: FloatingActionButtonVariant): SurfaceMaterial | undefined {
  if (variant !== "glass" && variant !== "glass-prominent") return undefined;
  const { fill, border } = fabPalette(colors, variant);
  return {
    tint: variant === "glass-prominent" ? colors.accent : undefined,
    fallback: { background: fill, borderColor: border },
  };
}

export const floatingActionButtonStyles: FloatingActionButtonStyles = {
  root: ({ tokens, variant, size, state }) => {
    const { side } = fabMetrics[size];
    return {
      layout: {
        height: side,
        minWidth: side,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: state.extended ? tokens.spacing.xl : 0,
        gap: tokens.spacing.sm,
      },
      style: {
        background: fabPalette(tokens.colors, variant).fill,
        cornerRadius: side / 2,
        cornerCurve: "continuous",
        opacity: state.disabled ? tokens.opacity.disabled : 1,
      },
    };
  },
  icon: ({ tokens, variant, size, state }) => ({
    layout: { alignItems: "center", justifyContent: "center" },
    style: { opacity: state.busy ? 0 : 1 },
    text: { color: fabPalette(tokens.colors, variant).foreground, fontSize: fabMetrics[size].glyph },
  }),
  label: ({ tokens, variant }) => ({
    text: {
      ...textStyle(tokens, "headline", fabPalette(tokens.colors, variant).foreground),
      numberOfLines: 1,
    },
  }),
  // The spinner covers the glyph's box, so neither shape changes size while busy.
  busyIndicator: ({ tokens, variant, size }) => ({
    layout: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: "center",
      justifyContent: "center",
    },
    text: { color: fabPalette(tokens.colors, variant).foreground, fontSize: fabMetrics[size].glyph },
  }),
};
