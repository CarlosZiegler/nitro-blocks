import type { PartStyles, StyleContext } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import { buttonPalette, type ActionPalette } from "../button/styles";
import type { SurfaceMaterial } from "../pressable-feedback/press-surface";
import type { IconButtonState } from "./primitive";

export type { IconButtonShape } from "./primitive";

export type IconButtonPart = "root" | "icon" | "busyIndicator";
export type IconButtonVariant = "primary" | "secondary" | "tertiary" | "ghost" | "danger" | "glass";
export type IconButtonSize = "sm" | "md" | "lg";
export type IconButtonStyles = PartStyles<
  IconButtonPart,
  IconButtonVariant,
  IconButtonSize,
  IconButtonState
>;
export type IconButtonStyleContext = StyleContext<IconButtonVariant, IconButtonSize, IconButtonState>;

export function iconButtonPalette(colors: ThemeTokens["colors"], variant: IconButtonVariant): ActionPalette {
  return buttonPalette(colors, variant);
}

export function iconButtonMaterial(
  colors: ThemeTokens["colors"],
  variant: IconButtonVariant,
): SurfaceMaterial | undefined {
  return variant === "glass" ? { fallback: { background: colors.default } } : undefined;
}

/** Glyph sizes that read like SF Symbols in UIKit bar buttons. */
export const iconGlyphSize: Record<IconButtonSize, number> = { sm: 15, md: 19, lg: 22 };

export const iconButtonStyles: IconButtonStyles = {
  root: ({ tokens, variant, size, state }) => {
    const side = tokens.control[size];
    const { fill, border } = iconButtonPalette(tokens.colors, variant);
    return {
      layout: {
        width: side,
        height: side,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: border ? 1 : 0,
      },
      style: {
        background: fill,
        borderColor: border,
        cornerRadius: state.shape === "circle" ? side / 2 : Math.min(tokens.radius.control, side / 2),
        cornerCurve: "continuous",
        opacity: state.disabled ? tokens.opacity.disabled : 1,
      },
    };
  },
  icon: ({ tokens, variant, size, state }) => ({
    layout: { alignItems: "center", justifyContent: "center" },
    // The glyph steps aside for the spinner and keeps its place.
    style: { opacity: state.busy ? 0 : 1 },
    text: { color: iconButtonPalette(tokens.colors, variant).foreground, fontSize: iconGlyphSize[size] },
  }),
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
    text: { color: iconButtonPalette(tokens.colors, variant).foreground, fontSize: iconGlyphSize[size] },
  }),
};
