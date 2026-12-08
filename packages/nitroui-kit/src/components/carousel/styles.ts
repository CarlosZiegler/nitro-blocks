import type { PartStyles } from "../../parts";
import type { ThemeTokens } from "../../theme/tokens";
import type { CarouselSize, CarouselState, CarouselVariant, carouselPrimitive } from "./primitive";
import type {
  PageIndicatorSize,
  PageIndicatorState,
  PageIndicatorVariant,
  pageIndicatorPrimitive,
} from "./page-indicator-model";

export type CarouselPart = (typeof carouselPrimitive.parts)[number];
export type CarouselStyles = PartStyles<CarouselPart, CarouselVariant, CarouselSize, CarouselState>;

export type PageIndicatorPart = (typeof pageIndicatorPrimitive.parts)[number];
export type PageIndicatorStyles = PartStyles<PageIndicatorPart, PageIndicatorVariant, PageIndicatorSize, PageIndicatorState>;

/** A `#RRGGBB` color with an alpha byte; other formats pass through unchanged. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const byte = Math.round(Math.min(Math.max(alpha, 0), 1) * 255);
  return color + byte.toString(16).padStart(2, "0").toUpperCase();
}

export const carouselStyles: CarouselStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  viewport: () => ({ layout: { height: 220 } }),
  item: ({ tokens, state }) => ({
    style: {
      background: tokens.colors.surfaceSecondary,
      cornerRadius: tokens.radius.card,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
  }),
  indicator: () => ({ layout: { alignSelf: "center" } }),
};

/** Dot diameter, active pill length and spacing per size. Every indicator keeps a 44 pt target. */
export const pageIndicatorMetrics = {
  sm: { dot: 6, active: 18, spacing: 6 },
  md: { dot: 8, active: 22, spacing: 8 },
} as const satisfies Record<PageIndicatorSize, { dot: number; active: number; spacing: number }>;

/** Width of the drawn dots: the visible window, with the stretched pill when the variant has one. */
export function pageIndicatorWidth(
  count: number,
  maxVisible: number,
  variant: PageIndicatorVariant,
  metrics: { dot: number; active: number; spacing: number },
): number {
  const visible = Math.max(0, Math.min(count, Math.max(maxVisible, 1)));
  if (visible === 0) return 0;
  const extra = variant === "stretch" ? Math.max(metrics.active - metrics.dot, 0) : 0;
  return visible * metrics.dot + (visible - 1) * metrics.spacing + extra;
}

export function pageIndicatorColors(tokens: ThemeTokens) {
  return { active: tokens.colors.foreground, inactive: withAlpha(tokens.colors.muted, 0.42) };
}

export const pageIndicatorStyles: PageIndicatorStyles = {
  root: ({ tokens, state }) => ({
    layout: {
      height: 44,
      minWidth: 44,
      paddingHorizontal: tokens.spacing.sm,
      alignItems: "center",
      justifyContent: "center",
    },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  dot: ({ tokens, size }) => ({
    layout: { width: pageIndicatorMetrics[size].dot, height: pageIndicatorMetrics[size].dot },
    style: { background: pageIndicatorColors(tokens).inactive },
  }),
  activeDot: ({ tokens, size, variant }) => ({
    layout: {
      width: variant === "stretch" ? pageIndicatorMetrics[size].active : pageIndicatorMetrics[size].dot,
      height: pageIndicatorMetrics[size].dot,
    },
    style: { background: pageIndicatorColors(tokens).active },
  }),
};
