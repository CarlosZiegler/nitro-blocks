import type { PartStyles, StyleContext } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import { iconButtonStyles, type IconButtonPart, type IconButtonSize } from "../icon-button/styles";
import type { SurfaceMaterial } from "../pressable-feedback/press-surface";
import type { CloseButtonState } from "./primitive";

/** `glass` floats over content like the iOS 26 sheet close button; `plain` sits on a surface. */
export type CloseButtonVariant = "glass" | "plain";
export type CloseButtonStyles = PartStyles<
  IconButtonPart,
  CloseButtonVariant,
  IconButtonSize,
  CloseButtonState
>;
export type CloseButtonStyleContext = StyleContext<CloseButtonVariant, IconButtonSize, CloseButtonState>;

/** `xmark` is a wide glyph, so it draws a little smaller than other icons at the same size. */
export const closeGlyphSize: Record<IconButtonSize, number> = { sm: 12, md: 15, lg: 18 };

const asIconButton = (context: CloseButtonStyleContext) =>
  ({ ...context, variant: context.variant === "glass" ? "glass" : "tertiary" }) as const;

export const closeButtonStyles: CloseButtonStyles = {
  root: (context) => iconButtonStyles.root?.(asIconButton(context)) ?? {},
  icon: (context) => {
    const base = iconButtonStyles.icon?.(asIconButton(context)) ?? {};
    const { colors } = context.tokens;
    return {
      ...base,
      text: {
        ...base.text,
        color: context.variant === "plain" ? colors.muted : colors.foreground,
        fontSize: closeGlyphSize[context.size],
      },
    };
  },
  busyIndicator: (context) => iconButtonStyles.busyIndicator?.(asIconButton(context)) ?? {},
};

export function closeButtonMaterial(
  colors: ThemeTokens["colors"],
  variant: CloseButtonVariant,
): SurfaceMaterial | undefined {
  return variant === "glass" ? { fallback: { background: colors.default } } : undefined;
}
