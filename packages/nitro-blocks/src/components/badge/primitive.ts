import { defaultTokens } from "../../theme/tokens";
import { textScalingOf } from "../../theme/dynamic-type";
import { textStyle } from "../../theme/type-style";
import { definePrimitive } from "../../core";
import { resolvePartStyle, type PartStyles, type StyleContext } from "../../parts";
import type { ThemeTokens } from "../../theme";

export type BadgeIntent = "default" | "accent" | "success" | "warning" | "danger";
export type BadgeVariant = "solid" | "soft" | "outline";
export type BadgeSize = "sm" | "md" | "lg";
export type BadgePlacement = "top-end" | "top-start" | "bottom-end" | "bottom-start";

export type BadgeState = {
  readonly displayLabel: string;
  readonly spokenLabel: string;
  readonly count: number | undefined;
  readonly hasDot: boolean;
  readonly intent: BadgeIntent;
};

export interface BadgeActions {
  getState(): BadgeState;
}

export const badgePrimitive = definePrimitive<BadgeState, BadgeActions>()({
  parts: ["root", "dot", "label"],
});

export type BadgePart = (typeof badgePrimitive.parts)[number];
export type BadgeStyles = PartStyles<BadgePart, BadgeVariant, BadgeSize, BadgeState>;
export type BadgeStyleContext = StyleContext<BadgeVariant, BadgeSize, BadgeState>;

export function normalizeBadgeCount(count: number): number {
  return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
}

export function formatBadgeCount(count: number, maxCount = 99): string {
  const safeMax = Math.max(1, Math.floor(maxCount));
  const safeCount = normalizeBadgeCount(count);
  return safeCount > safeMax ? `${safeMax}+` : String(safeCount);
}

export function resolveBadgeText({
  label,
  count,
  maxCount = 99,
  accessibilityLabel,
}: {
  label?: string;
  count?: number;
  maxCount?: number;
  accessibilityLabel?: string;
}): { displayLabel: string; spokenLabel: string } {
  const displayLabel =
    label !== undefined ? label : count !== undefined ? formatBadgeCount(count, maxCount) : "";
  const defaultSpoken =
    label !== undefined ? label : count !== undefined ? String(normalizeBadgeCount(count)) : "";
  const spokenLabel = accessibilityLabel ?? defaultSpoken;
  return { displayLabel, spokenLabel };
}

export function badgeSwatchFor(
  intent: BadgeIntent,
  variant: BadgeVariant,
  tokens: ThemeTokens,
): { bg: string; fg: string; border: string; dot: string } {
  const { colors } = tokens;
  if (intent === "default") {
    if (variant === "solid") {
      return { bg: colors.default, fg: colors.defaultForeground, border: "transparent", dot: colors.defaultForeground };
    }
    if (variant === "outline") {
      return { bg: "transparent", fg: colors.foreground, border: colors.border, dot: colors.foreground };
    }
    return { bg: colors.surfaceSecondary, fg: colors.foreground, border: "transparent", dot: colors.muted };
  }
  const fill = colors[intent];
  const onFill = colors[`${intent}Foreground`];
  const soft = colors[`${intent}Soft`];
  const onSoft = colors[`${intent}SoftForeground`];
  if (variant === "solid") return { bg: fill, fg: onFill, border: "transparent", dot: onFill };
  if (variant === "outline") return { bg: "transparent", fg: onSoft, border: fill, dot: fill };
  return { bg: soft, fg: onSoft, border: "transparent", dot: fill };
}

const badgeMetrics: Record<
  BadgeSize,
  { px: number; py: number; font: number; dot: number; gap: number; min: number }
> = {
  sm: { px: 7, py: 2, font: 11, dot: 6, gap: 4, min: 16 },
  md: { px: 9, py: 3, font: 13, dot: 8, gap: 5, min: 20 },
  lg: { px: 11, py: 5, font: 15, dot: 9, gap: 6, min: 24 },
};

export function badgeMetricsFor(size: BadgeSize) {
  return badgeMetrics[size];
}

export function badgeAnchorLayout(placement: BadgePlacement = "top-end") {
  const inset = -4;
  switch (placement) {
    case "top-start":
      return { position: "absolute" as const, top: inset, left: inset };
    case "bottom-end":
      return { position: "absolute" as const, bottom: inset, right: inset };
    case "bottom-start":
      return { position: "absolute" as const, bottom: inset, left: inset };
    default:
      return { position: "absolute" as const, top: inset, right: inset };
  }
}

export function resolveBadgePartStyle(
  part: BadgePart,
  context: BadgeStyleContext,
  styles?: BadgeStyles,
) {
  const defaults: BadgeStyles = {
    root: ({ size, state, variant }) => {
      const swatch = badgeSwatchFor(state.intent, variant, context.tokens);
      const metrics = badgeMetrics[size];
      const dotOnly = state.hasDot && state.displayLabel.length === 0;
      return {
        layout: dotOnly
          ? {
              width: metrics.min,
              height: metrics.min,
              alignItems: "center",
              justifyContent: "center",
            }
          : {
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: metrics.px,
              paddingVertical: metrics.py,
              gap: metrics.gap,
              minHeight: metrics.min,
              borderWidth: variant === "outline" ? 1 : 0,
            },
        style: {
          background: swatch.bg,
          borderColor: swatch.border,
          cornerRadius: context.tokens.radius.pill,
          cornerCurve: "continuous",
        },
      };
    },
    dot: ({ size, state, variant }) => {
      const swatch = badgeSwatchFor(state.intent, variant, context.tokens);
      return {
        layout: { width: badgeMetrics[size].dot, height: badgeMetrics[size].dot },
        style: { background: swatch.dot, cornerRadius: badgeMetrics[size].dot / 2 },
      };
    },
    label: ({ size, state, variant, tokens }) => {
      const role = size === "sm" ? "caption2" : size === "md" ? "footnote" : "subheadline";
      const text = textStyle(tokens, role, badgeSwatchFor(state.intent, variant, tokens).fg, "semibold");
      const atDefaultSize = textScalingOf(tokens)?.text ?? tokens.text;
      return {
        text: {
          ...text,
          lineHeight: atDefaultSize[role].lineHeight === defaultTokens.light.text[role].lineHeight
            ? undefined : text.lineHeight,
        },
      };
    },
  };
  return resolvePartStyle(part, context, defaults, styles);
}
