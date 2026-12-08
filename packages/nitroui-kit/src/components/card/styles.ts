import { textStyle } from "../../theme/type-style";
import type { PartStyles } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type { CardPart } from "./types";
import type { CardSize, CardState, CardVariant } from "./primitive";

export type CardStyles = PartStyles<CardPart, CardVariant, CardSize, CardState>;

export const pressableCardLayout = { flexGrow: 1, minWidth: 44, minHeight: 44 } as const;

const padding = { sm: "md", md: "lg", lg: "xl" } as const;
const titleVariant = { sm: "headline", md: "headline", lg: "title3" } as const;
const descriptionVariant = { sm: "footnote", md: "subheadline", lg: "subheadline" } as const;

function fill(tokens: ThemeTokens, variant: CardVariant) {
  switch (variant) {
    case "default":
      return tokens.colors.surface;
    case "secondary":
      return tokens.colors.surfaceSecondary;
    case "tertiary":
      return tokens.colors.surfaceTertiary;
    default:
      // Outline cards show the screen behind them; glass draws its own material.
      return undefined;
  }
}

export const cardStyles: CardStyles = {
  root: ({ tokens, variant, size, state }) => ({
    layout: {
      minHeight: state.pressable ? 44 : undefined,
      padding: tokens.spacing[padding[size]],
      gap: size === "sm" ? tokens.spacing.sm : tokens.spacing.md,
      borderWidth: variant === "outline" ? 1 : undefined,
    },
    style: {
      ...(variant === "glass" ? {} : { background: fill(tokens, variant) }),
      ...(variant === "outline" ? { borderColor: tokens.colors.border } : {}),
      cornerRadius: tokens.radius.card,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
  }),
  header: ({ tokens }) => ({ layout: { gap: tokens.spacing.xxs } }),
  title: ({ tokens, size }) => ({ text: textStyle(tokens, titleVariant[size], tokens.colors.foreground) }),
  description: ({ tokens, size }) => ({
    text: textStyle(tokens, descriptionVariant[size], tokens.colors.muted),
  }),
  body: ({ tokens, size }) => ({
    layout: { gap: tokens.spacing.sm },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", tokens.colors.foreground),
  }),
  footer: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingTop: tokens.spacing.xs,
    },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
};
