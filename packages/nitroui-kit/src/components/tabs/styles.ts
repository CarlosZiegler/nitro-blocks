import { textStyle } from "../../theme/type-style";
import type { PartStyles } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type { TabsSize, TabsState, TabsVariant, tabsPrimitive } from "./primitive";

export type TabsPart = (typeof tabsPrimitive.parts)[number];
export type TabsStyles = PartStyles<TabsPart, TabsVariant, TabsSize, TabsState>;

/** Every tab keeps a 44 pt touch target; the pill thumb is inset inside it. */
export const tabsMetrics = {
  sm: { height: 44, padding: 12, text: "footnote" },
  md: { height: 44, padding: 16, text: "subheadline" },
  lg: { height: 52, padding: 20, text: "body" },
} as const satisfies Record<TabsSize, { height: number; padding: number; text: keyof ThemeTokens["text"] }>;

function labelColor(tokens: ThemeTokens, variant: TabsVariant, state: TabsState) {
  if (variant === "glass") return state.selected ? tokens.colors.accentSoftForeground : tokens.colors.foreground;
  if (!state.selected) return tokens.colors.muted;
  return tokens.colors.foreground;
}

/** The strip height: the size's touch target, or taller when Dynamic Type grows the label. */
export function tabsHeight(tokens: ThemeTokens, size: TabsSize): number {
  const metrics = tabsMetrics[size];
  return Math.max(metrics.height, tokens.text[metrics.text].lineHeight + 2 * tokens.spacing.sm);
}

export const tabsStyles: TabsStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.md } }),
  list: ({ tokens, variant, size }) => ({
    layout: {
      height: tabsHeight(tokens, size),
      flexDirection: "row",
      overflow: variant === "glass" ? undefined : "hidden",
    },
    style:
      variant === "underline"
        ? undefined
        : {
            ...(variant === "pill" ? { background: tokens.colors.default } : {}),
            cornerRadius: variant === "glass" ? tabsHeight(tokens, size) / 2 : tokens.radius.full,
            cornerCurve: "continuous",
          },
  }),
  tab: ({ tokens, size, state }) => ({
    layout: {
      height: tabsHeight(tokens, size),
      minWidth: 44,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: tabsMetrics[size].padding,
    },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  label: ({ tokens, variant, size, state }) => {
    return {
      text: {
        ...textStyle(tokens, tabsMetrics[size].text, labelColor(tokens, variant, state), state.selected ? "semibold" : "medium"),
        numberOfLines: 1,
      },
    };
  },
  indicator: ({ tokens, variant }) => ({
    style: {
      background:
        variant === "underline"
          ? tokens.colors.accent
          : variant === "glass"
            ? tokens.colors.accentSoft
            : tokens.colors.surface,
      cornerRadius: variant === "underline" ? 1 : tokens.radius.full,
      cornerCurve: "continuous",
    },
  }),
  panel: () => ({ layout: {} }),
};
