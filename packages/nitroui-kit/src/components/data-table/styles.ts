import type { PartStyles } from "../../parts";
import { textStyle } from "../../theme";
import type { DataTableAlign, DataTableDensity, DataTableState, dataTablePrimitive } from "./primitive";

export type DataTablePart = (typeof dataTablePrimitive.parts)[number];
/** `plain` separates rows with hairlines; `striped` tints every other row. */
export type DataTableVariant = "plain" | "striped";
export type DataTableSize = DataTableDensity;
export type DataTableStyles = PartStyles<DataTablePart, DataTableVariant, DataTableSize, DataTableState>;

const justify = (align: DataTableAlign) =>
  align === "end" ? "flex-end" : align === "center" ? "center" : "flex-start";
const textAlign = (align: DataTableAlign) => align;

/** Horizontal padding inside a cell, by density. */
export function cellPadding(density: DataTableDensity) {
  return density === "compact" ? 8 : density === "standard" ? 12 : 16;
}

export const dataTableStyles: DataTableStyles = {
  root: ({ tokens }) => ({ layout: { flex: 1 }, style: { background: tokens.colors.background } }),
  header: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "stretch", borderBottomWidth: 1 },
    style: { background: tokens.colors.surfaceSecondary, borderColor: tokens.colors.separator },
  }),
  headerCell: ({ tokens, size, state }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: justify(state.align),
      gap: tokens.spacing.xs,
      paddingHorizontal: cellPadding(size),
      minHeight: 44,
    },
    style: state.sticky ? { background: tokens.colors.surfaceSecondary } : undefined,
  }),
  headerText: ({ tokens, state }) => ({
    text: {
      ...textStyle(tokens, "footnote", state.selected ? tokens.colors.foreground : tokens.colors.muted),
      fontWeight: "semibold",
      textAlign: textAlign(state.align),
      numberOfLines: 1,
    },
  }),
  sortIndicator: ({ tokens }) => ({ text: { color: tokens.colors.accent } }),
  row: ({ tokens, variant, state }) => ({
    layout: { flexDirection: "row", alignItems: "stretch", flex: 1, borderBottomWidth: variant === "plain" ? 1 : 0 },
    style: {
      background: state.selected
        ? tokens.colors.accentSoft
        : variant === "striped" && state.odd
          ? tokens.colors.surfaceSecondary
          : tokens.colors.background,
      borderColor: tokens.colors.separator,
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
  }),
  cell: ({ tokens, size, variant, state }) => ({
    layout: { flexDirection: "row", alignItems: "center", justifyContent: justify(state.align), paddingHorizontal: cellPadding(size) },
    style: state.sticky
      ? {
          background: state.selected
            ? tokens.colors.accentSoft
            : variant === "striped" && state.odd
              ? tokens.colors.surfaceSecondary
              : tokens.colors.background,
        }
      : undefined,
  }),
  cellText: ({ tokens, size, state }) => ({
    text: {
      ...textStyle(tokens, size === "compact" ? "subheadline" : "body"),
      textAlign: textAlign(state.align),
      numberOfLines: 1,
    },
  }),
  selection: () => ({ layout: { alignItems: "center", justifyContent: "center" } }),
  card: ({ tokens, state }) => ({
    layout: {
      marginHorizontal: tokens.spacing.lg,
      marginVertical: tokens.spacing.xs,
      padding: tokens.spacing.lg,
      gap: tokens.spacing.xs,
      flex: 1,
      borderWidth: state.selected ? 1.5 : 0,
    },
    style: {
      background: state.selected ? tokens.colors.accentSoft : tokens.colors.surface,
      borderColor: tokens.colors.accent,
      cornerRadius: tokens.radius.lg,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
  }),
  cardTitle: ({ tokens }) => ({ text: { ...textStyle(tokens, "headline"), numberOfLines: 1 } }),
  cardField: ({ tokens }) => ({ layout: { flexDirection: "row", justifyContent: "space-between", gap: tokens.spacing.md } }),
  cardLabel: ({ tokens }) => ({ text: { ...textStyle(tokens, "subheadline", tokens.colors.muted), numberOfLines: 1 } }),
  cardValue: ({ tokens }) => ({
    layout: { flexShrink: 1 },
    text: { ...textStyle(tokens, "subheadline"), numberOfLines: 1, textAlign: "end" },
  }),
  footer: ({ tokens }) => ({
    layout: { alignItems: "center", justifyContent: "center", padding: tokens.spacing.md, minHeight: 56 },
  }),
  pagination: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: tokens.spacing.md,
      paddingVertical: tokens.spacing.xs,
      borderTopWidth: 1,
    },
    style: { background: tokens.colors.surfaceSecondary, borderColor: tokens.colors.separator },
  }),
  status: ({ tokens }) => ({ layout: { flex: 1, justifyContent: "center", padding: tokens.spacing.lg } }),
};
