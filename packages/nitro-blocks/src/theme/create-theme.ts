import type { ComponentThemes } from "./index";
import {
  defaultTokens,
  deriveChartTokens,
  resolveThemeTokens,
  withLegacy,
  type ColorTokens,
  type DesignTokens,
  type Scheme,
  type KitTheme,
} from "./tokens";
import { validateTheme, validateOverrides } from "./validate-theme";

declare const __DEV__: boolean | undefined;

type DeepPartial<Value> = Value extends string | number | boolean | readonly unknown[] ? Value
  : Value extends object ? { [Key in keyof Value]?: DeepPartial<Value[Key]> }
  : Value;

type TokenOverrides = DeepPartial<Omit<DesignTokens, "colors" | "typography" | "components">> & {
  components?: ComponentThemes;
};

/** Shared overrides apply to both schemes. Scheme-specific overrides take precedence. */
export interface ThemeOptions extends TokenOverrides {
  /** Defaults to Slate. A theme built by createTheme can also serve as a base. */
  base?: KitTheme;
  /** Semantic colors for light appearance. */
  light?: Partial<ColorTokens>;
  /** Semantic colors for dark appearance. */
  dark?: Partial<ColorTokens>;
  /** Override any token group for a single appearance. */
  schemes?: Partial<Record<Scheme, TokenOverrides & { colors?: Partial<ColorTokens> }>>;
}

function dictionary(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Objects merge recursively. Arrays, including chart palettes and shadow layers, replace. */
function merge<Base extends object>(base: Base, patch: object | undefined): Base {
  if (patch === undefined) return base;
  const entries = Object.entries(base);
  const own = new Map<string, unknown>(entries);
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const previous = own.get(key);
    own.set(key, dictionary(previous) && dictionary(value) ? merge(previous, value) : value);
  }
  return Object.fromEntries(own) as Base;
}

const densityScale = { compact: 0.8, comfortable: 1, spacious: 1.25 } as const;

function resize<D extends string>(scale: Record<D, number>, ratio: number): Record<D, number> {
  return Object.fromEntries(
    Object.entries<number>(scale).map(([key, value]) => [key, Math.round(value * ratio * 2) / 2]),
  ) as Record<D, number>;
}

/** Build both appearances from one set of typed, deeply partial design-system overrides. */
export function createTheme(options: ThemeOptions = {}): KitTheme<DesignTokens> {
  const { base = defaultTokens, light, dark, schemes, ...shared } = options;
  const palettes = { light, dark };
  function build(scheme: Scheme): DesignTokens {
    const reference = resolveThemeTokens(base[scheme]);
    const local = schemes?.[scheme];
    const { colors: localColors, ...localTokens } = local ?? {};
    const palette = merge(merge(reference.colors, palettes[scheme]), localColors);
    const density = localTokens.density ?? shared.density ?? reference.density;
    const ratio = densityScale[density] / densityScale[reference.density];
    const overrides = merge(shared, localTokens);
    const tokens = merge({
      ...reference,
      spacing: ratio === 1 ? reference.spacing : resize(reference.spacing, ratio),
      control: ratio === 1 ? reference.control : resize(reference.control, ratio),
    }, overrides);
    const previousChart = deriveChartTokens(reference.colors);
    const derivedChart = deriveChartTokens(palette);
    const chart = { ...reference.chart };
    for (const key of ["positive", "negative", "grid", "axis", "track", "crosshair"] as const) {
      if (derivedChart[key] !== previousChart[key]) chart[key] = derivedChart[key];
    }
    // Preserve the base's categorical order and the legacy accent override.
    const [accent, ...remainingSeries] = reference.chart.series;
    chart.series = [localColors?.accent ?? palettes[scheme]?.accent ?? accent, ...remainingSeries];

    const text = { ...tokens.text };
    for (const role of Object.keys(text) as (keyof typeof text)[]) {
      const override = overrides.text?.[role];
      if (override?.fontSize !== undefined && override.lineHeight === undefined) {
        const original = reference.text[role];
        text[role] = { ...text[role], lineHeight: original.lineHeight * (override.fontSize / original.fontSize) };
      }
    }
    const pressed = overrides.motion?.pressedOpacity ?? overrides.opacity?.pressed
      ?? tokens.motion.pressedOpacity;
    const result = {
      ...tokens,
      colors: withLegacy(palette),
      chart: merge(chart, overrides.chart),
      text,
      typography: {
        ...reference.typography,
        body: overrides.text?.body?.fontSize ?? reference.typography.body,
        caption: overrides.text?.footnote?.fontSize ?? reference.typography.caption,
        headline: overrides.text?.headline?.fontSize ?? reference.typography.headline,
        title: overrides.text?.title2?.fontSize ?? reference.typography.title,
        largeTitle: overrides.text?.largeTitle?.fontSize ?? reference.typography.largeTitle,
      },
      motion: { ...tokens.motion, pressedOpacity: pressed },
      opacity: { ...tokens.opacity, pressed },
    };
    if (typeof __DEV__ === "undefined" || __DEV__) validateTheme(result, scheme);
    return result;
  }

  if (typeof __DEV__ === "undefined" || __DEV__) validateOverrides(options);
  return { light: build("light"), dark: build("dark") };
}

/** Backwards-compatible name for createTheme, including its original color and radius overrides. */
export const createTokens = createTheme;
