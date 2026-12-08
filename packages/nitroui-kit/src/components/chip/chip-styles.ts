import type { PartStyles } from "../../parts";
import type { ColorTokens } from "../../theme";
import type {
  ChipColor,
  ChipSize,
  ChipState,
  ChipVariant,
  chipPrimitive,
} from "./primitive";

export type ChipPart = (typeof chipPrimitive.parts)[number];
export type ChipStyles = PartStyles<ChipPart, ChipVariant, ChipSize, ChipState>;

export const chipMetrics: Record<
  ChipSize,
  { minHeight: number; staticHeight: number; padding: number; font: number; icon: number; gap: number }
> = {
  sm: { minHeight: 44, staticHeight: 30, padding: 12, font: 13, icon: 14, gap: 4 },
  md: { minHeight: 44, staticHeight: 36, padding: 16, font: 15, icon: 16, gap: 6 },
  lg: { minHeight: 48, staticHeight: 44, padding: 20, font: 16, icon: 18, gap: 8 },
};

function chipPalette(colors: ColorTokens, color: ChipColor) {
  switch (color) {
    case "accent":
      return {
        fill: colors.accent,
        foreground: colors.accentForeground,
        soft: colors.accentSoft,
        softForeground: colors.accentSoftForeground,
        border: colors.accent,
      };
    case "success":
      return {
        fill: colors.success,
        foreground: colors.successForeground,
        soft: colors.successSoft,
        softForeground: colors.successSoftForeground,
        border: colors.success,
      };
    case "warning":
      return {
        fill: colors.warning,
        foreground: colors.warningForeground,
        soft: colors.warningSoft,
        softForeground: colors.warningSoftForeground,
        border: colors.warning,
      };
    case "danger":
      return {
        fill: colors.danger,
        foreground: colors.dangerForeground,
        soft: colors.dangerSoft,
        softForeground: colors.dangerSoftForeground,
        border: colors.danger,
      };
    default:
      return {
        fill: colors.default,
        foreground: colors.defaultForeground,
        soft: colors.surfaceSecondary,
        softForeground: colors.foreground,
        border: colors.border,
      };
  }
}

export function resolveChipColors(colors: ColorTokens, variant: ChipVariant, state: ChipState) {
  const palette = chipPalette(colors, state.color);
  if (state.selected) {
    const background = state.color === "default" ? colors.accent : palette.fill;
    const foreground = state.color === "default" ? colors.accentForeground : palette.foreground;
    return { background, foreground, borderColor: undefined, borderWidth: 0 };
  }
  switch (variant) {
    case "primary":
      return {
        background: palette.fill,
        foreground: palette.foreground,
        borderColor: undefined,
        borderWidth: 0,
      };
    case "secondary":
      return {
        background: colors.surface,
        foreground: state.color === "default" ? colors.foreground : palette.softForeground,
        borderColor: palette.border,
        borderWidth: 1,
      };
    case "tertiary":
      return {
        background: "transparent",
        foreground: state.color === "default" ? colors.foreground : palette.fill,
        borderColor: palette.border,
        borderWidth: 1,
      };
    case "soft":
      return {
        background: palette.soft,
        foreground: palette.softForeground,
        borderColor: undefined,
        borderWidth: 0,
      };
  }
}

export const chipDefaults: ChipStyles = {
  root: ({ tokens, variant, size, state }) => {
    const m = chipMetrics[size];
    const interactive = state.selectable || state.removable;
    const splitTargets = state.selectable && state.hasRemoveSlot;
    const height = interactive ? m.minHeight : m.staticHeight;
    const paint = resolveChipColors(tokens.colors, variant, state);
    return {
      layout: {
        minHeight: height,
        minWidth: interactive ? 44 : undefined,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: splitTargets ? 0 : m.padding,
        paddingRight: state.hasRemoveSlot ? tokens.spacing.xxs : m.padding,
        gap: splitTargets ? 0 : m.gap,
        borderWidth: paint.borderWidth,
      },
      style: {
        background: paint.background,
        borderColor: paint.borderColor,
        cornerRadius: height / 2,
        cornerCurve: "continuous",
        opacity: state.disabled ? tokens.opacity.disabled : 1,
      },
    };
  },
  leading: () => ({
    layout: { alignItems: "center", justifyContent: "center" },
  }),
  label: ({ tokens, variant, size, state }) => {
    const paint = resolveChipColors(tokens.colors, variant, state);
    return {
      text: {
        color: paint.foreground,
        fontSize: chipMetrics[size].font,
        fontWeight: "medium",
      },
    };
  },
  remove: ({ tokens, variant, size, state }) => {
    const paint = resolveChipColors(tokens.colors, variant, state);
    const splitTargets = state.selectable && state.hasRemoveSlot;
    return {
      layout: {
        minWidth: 44,
        minHeight: 44,
        marginLeft: splitTargets ? 0 : -tokens.spacing.xs,
        alignItems: "center",
        justifyContent: "center",
      },
      text: {
        color: paint.foreground,
        fontSize: chipMetrics[size].font + 2,
        fontWeight: "semibold",
      },
    };
  },
};
