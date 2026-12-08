import type { FontAsset } from "nitro-ui-renderer";
import type { ComponentThemes } from "./index";

/**
 * Design tokens. Color names follow intent, not appearance: a bare name is a fill
 * (`accent`) and its `Foreground` pair is the text and icon color drawn on that fill.
 */
export type Scheme = "light" | "dark";

export type IntentColor = "accent" | "success" | "warning" | "danger";

type IntentColors<Name extends string> = Record<
  Name | `${Name}Foreground` | `${Name}Soft` | `${Name}SoftForeground`,
  string
>;

export type ColorTokens = IntentColors<IntentColor> & {
  /** Screen background behind grouped content. */
  background: string;
  /** Primary text and icons on `background` and `surface`. */
  foreground: string;
  /** Secondary text: hints, descriptions, captions. */
  muted: string;
  /** Content containers: cards, grouped lists, fields at rest. */
  surface: string;
  surfaceForeground: string;
  surfaceSecondary: string;
  surfaceTertiary: string;
  /** Floating layers that sit above content: menus, popovers, toasts, sheets. */
  overlay: string;
  overlayForeground: string;
  /** Neutral fill for secondary controls such as secondary buttons and chips. */
  default: string;
  defaultForeground: string;
  fieldBackground: string;
  fieldForeground: string;
  fieldPlaceholder: string;
  fieldBorder: string;
  border: string;
  separator: string;
  /** Focus ring and the selected outline of an active field. */
  focus: string;
  link: string;
  /** Dimming layer behind modal content. */
  backdrop: string;
};

/** Names kept for families written before the semantic palette. Prefer the semantic names. */
export type LegacyColorTokens = Record<
  | "text"
  | "textSecondary"
  | "surfaceElevated"
  | "primary"
  | "onPrimary"
  | "dangerText"
  | "dangerFill"
  | "onDanger",
  string
>;

export type SpacingToken =
  "none" | "xxs" | "xs" | "sm" | "md" | "lg" | "xl" | "xxl" | "xxxl" | "gutter";
export type RadiusToken =
  | "none"
  | "xs"
  | "sm"
  | "md"
  | "lg"
  | "xl"
  | "xxl"
  | "full"
  | "field"
  | "control"
  | "card"
  | "sheet"
  | "pill";

export type TextVariant =
  | "largeTitle"
  | "title1"
  | "title2"
  | "title3"
  | "headline"
  | "body"
  | "callout"
  | "subheadline"
  | "footnote"
  | "caption1"
  | "caption2";

export type FontWeight = "regular" | "medium" | "semibold" | "bold";

export interface TextStyleToken {
  fontSize: number;
  lineHeight: number;
  fontWeight: FontWeight;
  /** A bundled face for this role, overriding the family. */
  font?: FontAsset;
}

/** A bundled face for each weight. Unspecified weights use the regular face when available. */
export type FontFamily = Partial<Record<FontWeight, FontAsset | null>>;

export interface FontFamilies {
  /** Default family for the kit. */
  body?: FontFamily;
  /** Optional family for largeTitle, title1, title2 and title3. */
  heading?: FontFamily;
}

export type Density = "compact" | "comfortable" | "spacious";

export interface MaterialTokens {
  /** Use Liquid Glass on supported surfaces when accessibility settings allow it. */
  glass: boolean;
}

/**
 * Durations by intent. The first four are the original scale; the others name what the motion is
 * for, so a family picks the intent and themes can tune each one.
 */
export type MotionDurationToken =
  | "instant"
  | "fast"
  | "normal"
  | "slow"
  /** A short press-in, e.g. the scale of a pressed control. The action never waits for it. */
  | "pressIn"
  /** Color, focus, icon and highlight changes, e.g. a press highlight fading out. */
  | "stateChange"
  /** A surface the kit draws leaving, e.g. a dismissed toast. */
  | "exit"
  /** A surface the kit draws arriving, e.g. a new toast. */
  | "enter"
  /** Reversible expansion, e.g. an accordion item or a disclosure chevron. */
  | "disclosure"
  /** A confirmed value moving, e.g. a progress bar. */
  | "valueChange"
  /** Delay between a few decorative items that enter together. Cap the total. */
  | "stagger"
  /** One skeleton breath or sweep. Pulse is the default; shimmer is the option. */
  | "shimmerCycle"
  /** A chart drawing itself in on first appearance: a line tracing, bars growing, a ring sweeping. */
  | "reveal";

/** The curves NitroUI's `View.animate` takes. */
export type MotionEasing = "easeOut" | "easeIn" | "easeInOut" | "linear";

/** The original four durations, which every theme sets. */
type LegacyDurationToken = "instant" | "fast" | "normal" | "slow";

/**
 * Motion tokens as a theme writes them. Durations are in seconds, matching NitroUI's
 * `View.animate`. Only the fields of the original theme shape are required: the intent durations,
 * `easing`, `highlightOpacity` and `enterOffset` are optional and `resolveMotionTokens` fills them,
 * so themes typed against the original shape still compile.
 */
export interface MotionTokens {
  duration: Record<LegacyDurationToken, number> & Partial<Record<MotionDurationToken, number>>;
  spring: Record<"snappy" | "smooth" | "bouncy", { duration: number; dampingRatio: number }>;
  /** Curves by intent: arrivals decelerate, exits accelerate, changes do both, loops are linear. */
  easing?: Partial<Record<"enter" | "exit" | "change" | "loop", MotionEasing>>;
  /** Scale applied to a pressed control. */
  pressedScale: number;
  /**
   * Share of the resting opacity a pressed control keeps when it dims instead of scaling. See
   * `resolvePressedOpacity` for how it combines with `opacity.pressed`.
   */
  pressedOpacity: number;
  /** Opacity of the foreground-colored highlight laid over a pressed row or tile. */
  highlightOpacity?: number;
  /** Distance, in points, a surface travels as it enters. */
  enterOffset?: number;
}

/** Motion tokens with every field filled, as the kit reads them after resolution. */
export interface ResolvedMotionTokens extends Required<Omit<MotionTokens, "duration" | "easing">> {
  duration: Record<MotionDurationToken, number>;
  easing: Record<"enter" | "exit" | "change" | "loop", MotionEasing>;
}

/** Fill the intent aliases a theme left out. State changes and exits follow `fast`, entrances follow `normal`. */
export function resolveMotionTokens(input: MotionTokens): ResolvedMotionTokens {
  const { duration } = input;
  return {
    ...input,
    duration: {
      pressIn: 0.08,
      stateChange: duration.fast,
      exit: duration.fast,
      enter: duration.normal,
      disclosure: duration.normal,
      valueChange: 0.22,
      stagger: 0.04,
      shimmerCycle: 1.15,
      reveal: 0.9,
      ...duration,
    },
    easing: { enter: "easeOut", exit: "easeIn", change: "easeInOut", loop: "linear", ...input.easing },
    pressedOpacity: input.pressedOpacity ?? DEFAULT_PRESSED_OPACITY,
    highlightOpacity: input.highlightOpacity ?? 0.12,
    enterOffset: input.enterOffset ?? 8,
  };
}

/**
 * Colors for data marks. `series` is the categorical order a chart assigns to its series; the first
 * one is the brand accent. Every series color keeps 3:1 against `surface` in its scheme.
 */
export interface ChartTokens {
  series: readonly [string, string, string, string, string, string];
  /** A value going up or a gain, e.g. a rising live line. */
  positive: string;
  /** A value going down or a loss. */
  negative: string;
  /** Horizontal and vertical guide lines behind the marks. */
  grid: string;
  /** Tick labels and axis titles. */
  axis: string;
  /** The scrub line and its dots' outline. */
  crosshair: string;
  /** The unfilled part of a ring and placeholder marks while loading. */
  track: string;
}

/** Chart colors for a palette that has none of its own: the intents first, then two neutrals of the accent. */
export function deriveChartTokens(colors: ColorTokens): ChartTokens {
  return {
    series: [colors.accent, colors.success, colors.warning, colors.danger, colors.accentSoftForeground, colors.muted],
    positive: colors.success,
    negative: colors.danger,
    grid: colors.surfaceTertiary,
    axis: colors.muted,
    crosshair: colors.muted,
    track: colors.default,
  };
}

export interface ShadowToken {
  offsetX: number;
  offsetY: number;
  blurRadius: number;
  color: string;
}

/** The light and dark token sets supplied to ThemeProvider or built by createTheme. */
export type KitTheme<Tokens extends ThemeTokens = ThemeTokens> = Record<Scheme, Tokens>;

/**
 * Theme tokens as a theme writes them: the shape apps typed their themes with before the motion
 * intents. `ThemeProvider` and `resolveThemeTokens` complete them into `ResolvedThemeTokens`.
 */
export interface ThemeTokens {
  colors: ColorTokens & LegacyColorTokens;
  spacing: Record<SpacingToken, number>;
  radius: Record<RadiusToken, number>;
  text: Record<TextVariant, TextStyleToken>;
  /** Font sizes kept for families written before `text`. Prefer `text`. */
  typography: Record<"body" | "caption" | "headline" | "title" | "largeTitle", number>;
  motion: MotionTokens;
  shadow: Record<"none" | "surface" | "overlay", readonly ShadowToken[]>;
  /** Interactive heights. Every target still keeps a 44 pt hit area. */
  control: Record<"sm" | "md" | "lg", number>;
  /**
   * `pressed` is kept for existing themes. After resolution it always equals
   * `motion.pressedOpacity`; see `resolvePressedOpacity`.
   */
  opacity: Record<"disabled" | "pressed", number>;
  /** Data colors for the chart families. Optional for themes written before them; see `deriveChartTokens`. */
  chart?: ChartTokens;
  fontFamilies?: FontFamilies;
  materials?: MaterialTokens;
  density?: Density;
  components?: ComponentThemes;
}

/** Theme tokens with every motion field filled, as `useTokens()` and style callbacks receive them. */
export interface ResolvedThemeTokens extends Omit<ThemeTokens, "motion" | "chart"> {
  motion: ResolvedMotionTokens;
  chart: ChartTokens;
}

/** All design-system groups, with defaults for themes written before these groups existed. */
export interface DesignTokens extends ResolvedThemeTokens {
  fontFamilies: FontFamilies;
  materials: MaterialTokens;
  density: Density;
  components: ComponentThemes;
}

/** The pressed opacity of the built-in themes, which set both fields to it. */
export const DEFAULT_PRESSED_OPACITY = 0.7;

/**
 * The one pressed opacity a theme resolves to. Before the motion intents the kit read
 * `opacity.pressed` and nothing read `motion.pressedOpacity`, which every theme still had to set,
 * usually to the default. So:
 *
 * - `motion.pressedOpacity` set to its own value (not the default) wins, also over `opacity.pressed`;
 * - otherwise `opacity.pressed` applies, so a theme that only customised it keeps its value;
 * - otherwise the default.
 *
 * A theme that sets `motion.pressedOpacity` to exactly the default and `opacity.pressed` to another
 * value cannot be told apart from an older theme, and gets `opacity.pressed`.
 */
export function resolvePressedOpacity(
  motion: Pick<MotionTokens, "pressedOpacity">,
  opacity: Partial<Pick<ThemeTokens["opacity"], "pressed">>,
): number {
  const own = motion.pressedOpacity as number | undefined;
  if (own !== undefined && own !== DEFAULT_PRESSED_OPACITY) return own;
  return opacity.pressed ?? own ?? DEFAULT_PRESSED_OPACITY;
}

/**
 * Complete a theme's tokens: fill the motion fields it leaves out and give `motion.pressedOpacity`
 * and `opacity.pressed` the same value (see `resolvePressedOpacity`).
 */
export function resolveThemeTokens(input: ThemeTokens): DesignTokens {
  const pressed = resolvePressedOpacity(input.motion, input.opacity);
  return {
    ...input,
    motion: { ...resolveMotionTokens(input.motion), pressedOpacity: pressed },
    opacity: { ...input.opacity, pressed },
    chart: input.chart ?? deriveChartTokens(input.colors),
    fontFamilies: input.fontFamilies ?? {},
    materials: input.materials ?? { glass: true },
    density: input.density ?? "comfortable",
    components: input.components ?? {},
  };
}

const spacing: ThemeTokens["spacing"] = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  gutter: 20,
};

const radius: ThemeTokens["radius"] = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 28,
  full: 999,
  field: 14,
  control: 14,
  card: 22,
  sheet: 28,
  pill: 999,
};

/** Apple's text styles at the default content size. */
const text: ThemeTokens["text"] = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: "bold" },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: "bold" },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: "bold" },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: "semibold" },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: "semibold" },
  body: { fontSize: 17, lineHeight: 22, fontWeight: "regular" },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: "regular" },
  subheadline: { fontSize: 15, lineHeight: 20, fontWeight: "regular" },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: "regular" },
  caption1: { fontSize: 12, lineHeight: 16, fontWeight: "regular" },
  caption2: { fontSize: 11, lineHeight: 13, fontWeight: "regular" },
};

const motion: ResolvedMotionTokens = {
  duration: {
    instant: 0,
    fast: 0.15,
    normal: 0.25,
    slow: 0.4,
    pressIn: 0.08,
    stateChange: 0.15,
    exit: 0.15,
    enter: 0.25,
    disclosure: 0.25,
    valueChange: 0.22,
    stagger: 0.04,
    shimmerCycle: 1.15,
    reveal: 0.9,
  },
  spring: {
    snappy: { duration: 0.3, dampingRatio: 0.86 },
    smooth: { duration: 0.45, dampingRatio: 1 },
    bouncy: { duration: 0.5, dampingRatio: 0.68 },
  },
  easing: { enter: "easeOut", exit: "easeIn", change: "easeInOut", loop: "linear" },
  pressedScale: 0.97,
  pressedOpacity: DEFAULT_PRESSED_OPACITY,
  highlightOpacity: 0.12,
  enterOffset: 8,
};

const shared = {
  spacing,
  radius,
  text,
  typography: { body: 16, caption: 13, headline: 17, title: 22, largeTitle: 34 },
  motion,
  control: { sm: 36, md: 44, lg: 52 },
  opacity: { disabled: 0.45, pressed: motion.pressedOpacity },
  fontFamilies: {},
  materials: { glass: true },
  density: "comfortable" as const,
  components: {},
};

export function withLegacy(colors: ColorTokens): ColorTokens & LegacyColorTokens {
  return {
    ...colors,
    text: colors.foreground,
    textSecondary: colors.muted,
    surfaceElevated: colors.overlay,
    primary: colors.accent,
    onPrimary: colors.accentForeground,
    dangerText: colors.danger,
    dangerFill: colors.danger,
    onDanger: colors.dangerForeground,
  };
}

/** The Ember palette: warm paper neutrals and a single ember accent. */
const emberLight: ColorTokens = {
  background: "#F7F5F0",
  foreground: "#2A1D17",
  muted: "#6F5E55",
  surface: "#FFFFFF",
  surfaceForeground: "#2A1D17",
  surfaceSecondary: "#F1EDE6",
  surfaceTertiary: "#E9E3DA",
  overlay: "#FFFFFF",
  overlayForeground: "#2A1D17",
  default: "#ECE6DD",
  defaultForeground: "#2A1D17",
  accent: "#CC4A0F",
  accentForeground: "#FFFFFF",
  accentSoft: "#FDEBDD",
  accentSoftForeground: "#9A3412",
  success: "#15803D",
  successForeground: "#FFFFFF",
  successSoft: "#DCF5E4",
  successSoftForeground: "#14532D",
  warning: "#B45309",
  warningForeground: "#FFFFFF",
  warningSoft: "#FEF0D6",
  warningSoftForeground: "#78350F",
  danger: "#B91C1C",
  dangerForeground: "#FFFFFF",
  dangerSoft: "#FDE4E2",
  dangerSoftForeground: "#7F1D1D",
  fieldBackground: "#FFFFFF",
  fieldForeground: "#2A1D17",
  fieldPlaceholder: "#8C7B70",
  fieldBorder: "#DDD4C8",
  border: "#E4D9CC",
  separator: "#E9E1D6",
  focus: "#CC4A0F",
  link: "#B8420B",
  backdrop: "#1A120E66",
};

const emberDark: ColorTokens = {
  background: "#120D0A",
  foreground: "#F5F1EA",
  muted: "#B3A396",
  surface: "#1C1511",
  surfaceForeground: "#F5F1EA",
  surfaceSecondary: "#261D18",
  surfaceTertiary: "#30251F",
  overlay: "#221A15",
  overlayForeground: "#F5F1EA",
  default: "#2E241E",
  defaultForeground: "#F5F1EA",
  accent: "#FF7A33",
  accentForeground: "#1A120E",
  accentSoft: "#3A1D0E",
  accentSoftForeground: "#FFB283",
  success: "#4ADE80",
  successForeground: "#052E16",
  successSoft: "#0F2A1A",
  successSoftForeground: "#86EFAC",
  warning: "#FBBF24",
  warningForeground: "#1F1300",
  warningSoft: "#2E2108",
  warningSoftForeground: "#FCD34D",
  danger: "#F87171",
  dangerForeground: "#2A0A0A",
  dangerSoft: "#3A1414",
  dangerSoftForeground: "#FCA5A5",
  fieldBackground: "#1C1511",
  fieldForeground: "#F5F1EA",
  fieldPlaceholder: "#8F7F73",
  fieldBorder: "#3A2D25",
  border: "#3A2D25",
  separator: "#2E241E",
  focus: "#FF7A33",
  link: "#FF9A5C",
  backdrop: "#000000A0",
};

/** Slate, the default cool neutral and blue palette. */
export const lightColors: ColorTokens = {
  background: "#F5F6F8",
  foreground: "#18181B",
  muted: "#51535D",
  surface: "#FFFFFF",
  surfaceForeground: "#18181B",
  surfaceSecondary: "#F0F1F4",
  surfaceTertiary: "#E5E7ED",
  overlay: "#FFFFFF",
  overlayForeground: "#18181B",
  default: "#E8EAF0",
  defaultForeground: "#202128",
  accent: "#0054C6",
  accentForeground: "#FFFFFF",
  accentSoft: "#E5EFFF",
  accentSoftForeground: "#003E99",
  success: "#086946",
  successForeground: "#FFFFFF",
  successSoft: "#DDF6EA",
  successSoftForeground: "#085338",
  warning: "#8D4900",
  warningForeground: "#FFFFFF",
  warningSoft: "#FFF0CC",
  warningSoftForeground: "#713900",
  danger: "#AE174B",
  dangerForeground: "#FFFFFF",
  dangerSoft: "#FCE5EC",
  dangerSoftForeground: "#8A123E",
  fieldBackground: "#FFFFFF",
  fieldForeground: "#18181B",
  fieldPlaceholder: "#60636E",
  fieldBorder: "#787B86",
  border: "#787B86",
  separator: "#797C87",
  focus: "#0054C6",
  link: "#004CB7",
  backdrop: "#10132266",
};

export const darkColors: ColorTokens = {
  background: "#090A0C",
  foreground: "#F5F5F7",
  muted: "#B0B2BD",
  surface: "#16171B",
  surfaceForeground: "#F5F5F7",
  surfaceSecondary: "#202126",
  surfaceTertiary: "#292B32",
  overlay: "#24252B",
  overlayForeground: "#F5F5F7",
  default: "#2A2C33",
  defaultForeground: "#F5F5F7",
  accent: "#76ADFF",
  accentForeground: "#07162F",
  accentSoft: "#112F57",
  accentSoftForeground: "#AFCDFF",
  success: "#64DDA7",
  successForeground: "#052719",
  successSoft: "#102F24",
  successSoftForeground: "#A3EECA",
  warning: "#FBC15F",
  warningForeground: "#281800",
  warningSoft: "#372914",
  warningSoftForeground: "#FFDA96",
  danger: "#FF819E",
  dangerForeground: "#360B18",
  dangerSoft: "#421827",
  dangerSoftForeground: "#FFADC0",
  fieldBackground: "#1B1C21",
  fieldForeground: "#F5F5F7",
  fieldPlaceholder: "#A4A7B3",
  fieldBorder: "#7C808E",
  border: "#7C808E",
  separator: "#7C808E",
  focus: "#82B6FF",
  link: "#93BFFF",
  backdrop: "#000000A0",
};

/** Slate's data palette: hues spread around the wheel, each at 3:1 or more on `surface`. */
export const lightChart: ChartTokens = {
  series: ["#0054C6", "#0B7F62", "#C2410C", "#7C3AED", "#BE185D", "#8A6100"],
  positive: "#086946",
  negative: "#AE174B",
  grid: "#E5E7ED",
  axis: "#51535D",
  crosshair: "#51535D",
  track: "#E8EAF0",
};

export const darkChart: ChartTokens = {
  series: ["#76ADFF", "#4FD1A5", "#FF9F6B", "#B79BFF", "#FF86B0", "#F2C14E"],
  positive: "#64DDA7",
  negative: "#FF819E",
  grid: "#26282E",
  axis: "#B0B2BD",
  crosshair: "#B0B2BD",
  track: "#2A2C33",
};

function preset(
  light: ColorTokens,
  dark: ColorTokens,
  shadowInk: string,
  charts: Record<Scheme, ChartTokens> = { light: deriveChartTokens(light), dark: deriveChartTokens(dark) },
): Record<Scheme, DesignTokens> {
  return {
    light: {
      ...shared,
      chart: charts.light,
      colors: withLegacy(light),
      shadow: {
        none: [],
        surface: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: shadowInk + "14" }],
        overlay: [{ offsetX: 0, offsetY: 8, blurRadius: 24, color: shadowInk + "29" }],
      },
    },
    dark: {
      ...shared,
      chart: charts.dark,
      colors: withLegacy(dark),
      shadow: {
        none: [],
        surface: [],
        overlay: [{ offsetX: 0, offsetY: 8, blurRadius: 24, color: "#00000066" }],
      },
    },
  };
}

export const baseThemes = {
  slate: preset(lightColors, darkColors, "#151922", { light: lightChart, dark: darkChart }),
  ember: preset(emberLight, emberDark, "#2A1D17"),
};

export const defaultTokens = baseThemes.slate;
