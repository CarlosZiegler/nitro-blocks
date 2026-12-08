import { textStyle } from "../../theme/type-style";
import type { PartStyles } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type { ToolbarSize, ToolbarState, ToolbarVariant, toolbarPrimitive } from "./primitive";

export type ToolbarPart = (typeof toolbarPrimitive.parts)[number];
export type ToolbarStyles = PartStyles<ToolbarPart, ToolbarVariant, ToolbarSize, ToolbarState>;

/** Capsule height and action width. Every action keeps a 44 pt touch target. */
export const toolbarMetrics = {
  sm: { height: 44, glyph: 17, padding: 2 },
  md: { height: 48, glyph: 19, padding: 2 },
  lg: { height: 52, glyph: 21, padding: 4 },
} as const satisfies Record<ToolbarSize, Record<string, number>>;

function actionColor(tokens: ThemeTokens, state: ToolbarState) {
  return state.prominent && !state.grouped ? tokens.colors.accentForeground : tokens.colors.foreground;
}

export const toolbarStyles: ToolbarStyles = {
  root: ({ tokens, size }) => ({
    layout: {
      minHeight: toolbarMetrics[size].height,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
  }),
  leading: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm } }),
  trailing: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm } }),
  title: ({ tokens, size }) => ({
    layout: { flexGrow: 1, flexShrink: 1, alignItems: "center", paddingHorizontal: tokens.spacing.xs },
    text: { ...textStyle(tokens, size === "lg" ? "title3" : "headline", tokens.colors.foreground), numberOfLines: 1 },
  }),
  subtitle: ({ tokens }) => ({ text: { ...textStyle(tokens, "caption1", tokens.colors.foreground), numberOfLines: 1 } }),
  group: ({ size }) => ({
    layout: {
      height: toolbarMetrics[size].height,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: toolbarMetrics[size].padding,
    },
    style: { cornerRadius: toolbarMetrics[size].height / 2, cornerCurve: "continuous" },
  }),
  action: ({ tokens, size, state }) => ({
    layout: {
      height: state.grouped ? 44 : toolbarMetrics[size].height,
      minWidth: state.grouped ? 44 : toolbarMetrics[size].height,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.sm,
    },
    style: {
      cornerRadius: toolbarMetrics[size].height / 2,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
    text: {
      fontSize: toolbarMetrics[size].glyph,
      color: actionColor(tokens, state),
    },
  }),
  actionLabel: ({ tokens, state }) => ({
    text: {
      ...textStyle(tokens, "body", actionColor(tokens, state)),
      fontWeight: state.prominent ? "semibold" : "regular",
      numberOfLines: 1,
    },
  }),
};
