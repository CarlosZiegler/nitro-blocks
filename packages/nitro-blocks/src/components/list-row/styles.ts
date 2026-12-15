import { textStyle } from "../../theme/type-style";
import type { PartStyles } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type {
  ListRowSize,
  ListRowState,
  ListRowVariant,
  ListSectionState,
  ListSectionVariant,
  listRowPrimitive,
  listSectionPrimitive,
} from "./primitive";

export type ListRowPart = (typeof listRowPrimitive.parts)[number];
export type ListSectionPart = (typeof listSectionPrimitive.parts)[number];
export type ListRowStyles = PartStyles<ListRowPart, ListRowVariant, ListRowSize, ListRowState>;
export type ListSectionStyles = PartStyles<
  ListSectionPart,
  ListSectionVariant,
  ListRowSize,
  ListSectionState
>;

/** Row geometry in points. The inset keeps separators aligned with the row's text. */
export const listRowMetrics = {
  sm: { minHeight: 44, padding: 16, icon: 26, glyph: 15, gap: 12 },
  md: { minHeight: 52, padding: 16, icon: 30, glyph: 17, gap: 14 },
  lg: { minHeight: 60, padding: 16, icon: 34, glyph: 19, gap: 14 },
} as const satisfies Record<ListRowSize, Record<string, number>>;

/** Where a row's separator starts: under the text, past the icon tile when there is one. */
export function dividerInset(size: ListRowSize, hasLeading: boolean) {
  const metrics = listRowMetrics[size];
  return metrics.padding + (hasLeading ? metrics.icon + metrics.gap : 0);
}

const fills = {
  default: "surface",
  secondary: "surfaceSecondary",
  tertiary: "surfaceTertiary",
} as const;

export const listSectionStyles: ListSectionStyles = {
  section: ({ tokens, variant }) => ({
    layout: { overflow: "hidden" },
    style:
      variant === "transparent"
        ? undefined
        : {
            background: tokens.colors[fills[variant]],
            cornerRadius: tokens.radius.card,
            cornerCurve: "continuous",
          },
  }),
  header: ({ tokens, size }) => ({
    layout: { paddingHorizontal: listRowMetrics[size].padding, paddingBottom: tokens.spacing.xs },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  footer: ({ tokens, size }) => ({
    layout: { paddingHorizontal: listRowMetrics[size].padding, paddingTop: tokens.spacing.xs },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
};

export const listRowStyles: ListRowStyles = {
  row: ({ tokens, size, state }) => ({
    layout: {
      minHeight: listRowMetrics[size].minHeight,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: listRowMetrics[size].padding,
      paddingVertical: tokens.spacing.sm,
      gap: listRowMetrics[size].gap,
      flexGrow: 1,
      flexShrink: 1,
    },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  leading: () => ({ layout: { alignItems: "center", justifyContent: "center" } }),
  icon: ({ tokens, size }) => ({
    layout: {
      width: listRowMetrics[size].icon,
      height: listRowMetrics[size].icon,
      alignItems: "center",
      justifyContent: "center",
    },
    style: {
      cornerRadius: Math.round(listRowMetrics[size].icon * 0.26),
      cornerCurve: "continuous",
    },
    text: { fontSize: listRowMetrics[size].glyph },
  }),
  content: ({ tokens }) => ({ layout: { flexGrow: 1, flexShrink: 1, gap: tokens.spacing.xxs } }),
  title: ({ tokens, size, variant }) => ({
    text: textStyle(
      tokens,
      size === "sm" ? "subheadline" : "body",
      variant === "danger" ? tokens.colors.danger : tokens.colors.foreground,
    ),
  }),
  description: ({ tokens }) => ({ text: textStyle(tokens, "footnote", tokens.colors.muted) }),
  detail: ({ tokens, size }) => ({
    layout: { flexShrink: 0 },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", tokens.colors.muted),
  }),
  trailing: ({ tokens, size }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingRight: listRowMetrics[size].padding,
      minHeight: 44,
    },
    text: textStyle(tokens, "body", tokens.colors.muted),
  }),
  accessory: ({ tokens, variant }) => ({
    layout: { alignItems: "center", justifyContent: "center", minWidth: 12 },
    text: { color: variant === "choice" ? tokens.colors.accent : tokens.colors.muted, fontSize: 14 },
  }),
  divider: () => ({ layout: { position: "absolute", top: 0, left: 0, right: 0 } }),
};
