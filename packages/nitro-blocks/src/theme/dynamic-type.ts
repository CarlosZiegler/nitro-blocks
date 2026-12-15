import type { TextStyleToken, TextVariant, ThemeTokens } from "./tokens";

/** How much the person's text size setting scales each text role. */
export type TextScaleFactors = Readonly<Record<TextVariant, number>>;

/** Every text role, each an Apple text style with its own Dynamic Type curve. */
export const textScaleRoles: readonly TextVariant[] = [
  "largeTitle",
  "title1",
  "title2",
  "title3",
  "headline",
  "body",
  "callout",
  "subheadline",
  "footnote",
  "caption1",
  "caption2",
];

/** The default text size: nothing scales. */
export const unitTextScale: TextScaleFactors = Object.freeze(
  Object.fromEntries(textScaleRoles.map((role) => [role, 1])) as Record<TextVariant, number>,
);

/** Reads a factor per role. Missing or invalid factors count as 1; all ones return `unitTextScale`. */
export function readTextScale(factor: (role: TextVariant) => number): TextScaleFactors {
  let unit = true;
  const factors = {} as Record<TextVariant, number>;
  for (const role of textScaleRoles) {
    const value = factor(role);
    const valid = typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1;
    factors[role] = valid;
    if (Math.abs(valid - 1) > 1e-3) unit = false;
  }
  return unit ? unitTextScale : Object.freeze(factors);
}

/**
 * Scales each role's font size and line height together, so larger text gets taller lines instead
 * of overlapping ones. Returns the same table at the default size.
 */
export function scaleTextTokens(
  text: ThemeTokens["text"],
  factors: TextScaleFactors,
): ThemeTokens["text"] {
  if (factors === unitTextScale) return text;
  const scaled = {} as Record<TextVariant, TextStyleToken>;
  for (const role of textScaleRoles) {
    const base = text[role];
    const factor = factors[role];
    scaled[role] = {
      ...base,
      fontSize: Math.round(base.fontSize * factor * 2) / 2,
      lineHeight: Math.ceil(base.lineHeight * factor),
    };
  }
  return scaled;
}

/** The default-size text table and factors each scaled theme came from. */
const scaledThemes = new WeakMap<object, { text: ThemeTokens["text"]; factors: TextScaleFactors }>();

/** Theme tokens with scaled text, or the same object at the default size. */
export function withTextScale<Tokens extends Pick<ThemeTokens, "text">>(tokens: Tokens, factors: TextScaleFactors): Tokens {
  if (factors === unitTextScale) return tokens;
  const scaled = { ...tokens, text: scaleTextTokens(tokens.text, factors) };
  scaledThemes.set(scaled, { text: tokens.text, factors });
  return scaled;
}

/** How `withTextScale` scaled these tokens, or `undefined` when their text is at the default size. */
export function textScalingOf(
  tokens: object,
): { text: ThemeTokens["text"]; factors: TextScaleFactors } | undefined {
  return scaledThemes.get(tokens);
}

/** Return a theme text size to the default text size, undoing the `body` curve a native host applies. */
export function unscaledFontSize(size: number, factors: TextScaleFactors): number {
  return size / factors.body;
}

type TextMetric = "fontSize" | "lineHeight";
type TextMetrics = Partial<Record<TextMetric, number>>;

/** Lazy conversion for hosts that already scale sizes with their native body font metrics. */
const hostMetrics = new WeakMap<object, (metric: TextMetric) => number>();

export function setHostTextMetrics(text: object, read: (metric: TextMetric) => number): void {
  hostMetrics.set(text, read);
}

function hostMetric(metric: TextMetric, texts: (TextMetrics | undefined)[]): number | undefined {
  for (const text of texts) {
    if (text?.[metric] === undefined) continue;
    return hostMetrics.get(text)?.(metric) ?? text[metric];
  }
  return undefined;
}

/** A font size at the default iOS size, ready for a host that scales with UIFontMetrics. */
export function hostFontSize(...texts: (TextMetrics | undefined)[]): number | undefined {
  return hostMetric("fontSize", texts);
}

/** A line height at the default iOS size, ready for a host that scales with UIFontMetrics. */
export function hostLineHeight(text: TextMetrics | undefined): number | undefined {
  return hostMetric("lineHeight", [text]);
}

/** A size read straight from `tokens.text`, for the same native hosts. */
export function hostThemeFontSize(tokens: object, size: number): number {
  const scaling = textScalingOf(tokens);
  return scaling === undefined ? size : unscaledFontSize(size, scaling.factors);
}
