import { textStyle } from "../../theme/type-style";
import type { PartStyles } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type { AccordionSize, AccordionState, AccordionVariant, accordionPrimitive } from "./primitive";

export type AccordionPart = (typeof accordionPrimitive.parts)[number];
export type AccordionStyles = PartStyles<AccordionPart, AccordionVariant, AccordionSize, AccordionState>;

/** Trigger height, title step and chevron size. Every trigger keeps a 44 pt touch target. */
export const accordionMetrics = {
  sm: { height: 44, title: "subheadline", glyph: 12 },
  md: { height: 52, title: "headline", glyph: 14 },
  lg: { height: 60, title: "title3", glyph: 16 },
} as const satisfies Record<AccordionSize, { height: number; title: keyof ThemeTokens["text"]; glyph: number }>;

/** Horizontal padding inside the cards; the plain list lines up with the page instead. */
export function accordionInset(tokens: ThemeTokens, variant: AccordionVariant) {
  return variant === "default" ? 0 : tokens.spacing.lg;
}

const card = (tokens: ThemeTokens) =>
  ({ background: tokens.colors.surface, cornerRadius: tokens.radius.card, cornerCurve: "continuous" }) as const;

export const accordionStyles: AccordionStyles = {
  root: ({ tokens, variant }) => ({
    layout: {
      flexDirection: "column",
      gap: variant === "splitted" ? tokens.spacing.sm : 0,
      overflow: variant === "surface" ? "hidden" : undefined,
    },
    style: variant === "surface" ? card(tokens) : undefined,
  }),
  item: ({ tokens, variant }) => ({
    layout: { flexDirection: "column", overflow: variant === "splitted" ? "hidden" : undefined },
    style: variant === "splitted" ? card(tokens) : undefined,
  }),
  trigger: ({ tokens, variant, size, state }) => ({
    layout: {
      minHeight: accordionMetrics[size].height,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      paddingHorizontal: accordionInset(tokens, variant),
      paddingVertical: tokens.spacing.sm,
    },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  heading: ({ tokens }) => ({ layout: { flexGrow: 1, flexShrink: 1, gap: tokens.spacing.xxs } }),
  title: ({ tokens, size }) => ({ text: textStyle(tokens, accordionMetrics[size].title, tokens.colors.foreground) }),
  description: ({ tokens }) => ({ text: textStyle(tokens, "footnote", tokens.colors.muted) }),
  indicator: ({ tokens, size }) => ({
    layout: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
    text: { fontSize: accordionMetrics[size].glyph, color: tokens.colors.muted },
  }),
  content: ({ tokens, variant }) => ({
    layout: {
      paddingHorizontal: accordionInset(tokens, variant),
      paddingBottom: tokens.spacing.lg,
      gap: tokens.spacing.sm,
    },
  }),
};
