import {
  createContext,
  createElement,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { isLiquidGlassSupported } from "nitro-ui-glass";
import type { AnimationCurve } from "nitro-ui-renderer";
import { reduceMotion, reduceTransparency } from "../native/semantics/service";
import { textScale } from "../native/text/text-scale";
import { withTextScale } from "./dynamic-type";
import type { ComponentThemes as BuiltInComponentThemes } from "./components";
import {
  defaultTokens,
  resolveThemeTokens,
  type MotionEasing,
  type DesignTokens,
  type Scheme,
  type KitTheme,
} from "./tokens";

export {
  DEFAULT_PRESSED_OPACITY,
  darkChart,
  darkColors,
  defaultTokens,
  deriveChartTokens,
  lightChart,
  lightColors,
  resolveMotionTokens,
  resolvePressedOpacity,
  resolveThemeTokens,
  type ChartTokens,
  type ColorTokens,
  type Density,
  type DesignTokens,
  type FontFamilies,
  type FontFamily,
  type FontWeight,
  type IntentColor,
  type KitTheme,
  type LegacyColorTokens,
  type MaterialTokens,
  type MotionDurationToken,
  type MotionEasing,
  type MotionTokens,
  type RadiusToken,
  type ResolvedMotionTokens,
  type ResolvedThemeTokens,
  type Scheme,
  type ShadowToken,
  type SpacingToken,
  type TextStyleToken,
  type TextVariant,
  type ThemeTokens,
} from "./tokens";
export { createTheme, createTokens, type ThemeOptions } from "./create-theme";
export { themes } from "./presets";
export type { ComponentTheme, ThemePartStyle } from "./components";
export { textStyle } from "./type-style";

/** App-wide component defaults. Augment this interface to add custom families. */
export interface ComponentThemes extends BuiltInComponentThemes {}

declare const __DEV__: boolean | undefined;
let warnedAboutThemeAndTokens = false;

/** Where a floating surface gets its material. */
export type Material = "glass" | "opaque";

export interface Theme {
  scheme: Scheme;
  /** The provider's theme with every motion field filled and Dynamic Type applied to `text`. */
  tokens: DesignTokens;
  /** The system preference (Reduce Motion, removed animations) or the app asks for less motion. */
  reducedMotion: boolean;
  reducedTransparency: boolean;
  /** The app asks for Liquid Glass where the kit uses it. */
  glass: boolean;
  /** Glass is drawn: requested, supported by the OS, and transparency is not reduced. */
  material: Material;
}

export function resolveMaterial(
  glass: boolean,
  reducedTransparency: boolean,
  supported: boolean = isLiquidGlassSupported,
): Material {
  return glass && supported && !reducedTransparency ? "glass" : "opaque";
}

export function resolveReducedTransparency(system: boolean, preferOpaque: boolean) {
  return system || preferOpaque;
}

/** Either the system preference or the app's request reduces motion. Neither can turn it back on. */
export function resolveReducedMotion(system: boolean, requested: boolean) {
  return system || requested;
}

function themeValue(
  scheme: Scheme,
  tokens: DesignTokens,
  reducedMotion: boolean,
  reducedTransparency: boolean,
  glass: boolean,
): Theme {
  return {
    scheme,
    tokens,
    reducedMotion,
    reducedTransparency,
    glass,
    material: resolveMaterial(glass, reducedTransparency),
  };
}

const ThemeContext = createContext<Theme>(
  themeValue("light", defaultTokens.light, false, false, true),
);

export function ThemeProvider({
  scheme,
  tokens,
  theme,
  reducedMotion = false,
  reducedTransparency = false,
  glass,
  children,
}: {
  scheme: Scheme;
  /** Motion intent aliases a theme leaves out are filled from its `fast` and `normal` durations. */
  tokens?: KitTheme;
  /** A design system from createTheme. Change this value to switch brands in place. */
  theme?: KitTheme;
  /**
   * Request reduced motion in addition to the system preference, which the provider follows live.
   * False does not override the system.
   */
  reducedMotion?: boolean;
  /** Request opaque surfaces in addition to the system Reduce Transparency preference. */
  reducedTransparency?: boolean;
  /** Request Liquid Glass on supported iOS versions. Off draws the opaque fallback everywhere. */
  glass?: boolean;
  children: ReactNode;
}) {
  if ((typeof __DEV__ === "undefined" || __DEV__) && theme && tokens && !warnedAboutThemeAndTokens) {
    warnedAboutThemeAndTokens = true;
    console.warn("NitroUI ThemeProvider received both theme and tokens. The theme prop takes precedence.");
  }
  const input = (theme ?? tokens ?? defaultTokens)[scheme];
  const requestedGlass = glass ?? input.materials?.glass ?? true;
  // Dynamic Type scales each text role's size and line height; Android's sp units already do.
  const textFactors = useSyncExternalStore(textScale.subscribe, textScale.getSnapshot);
  const resolved = useMemo(() => withTextScale(resolveThemeTokens(input), textFactors), [input, textFactors]);
  const systemReducedTransparency = useSyncExternalStore(
    reduceTransparency.subscribe,
    reduceTransparency.getSnapshot,
  );
  const systemReducedMotion = useSyncExternalStore(reduceMotion.subscribe, reduceMotion.getSnapshot);
  const preferOpaque = resolveReducedTransparency(systemReducedTransparency, reducedTransparency);
  const lessMotion = resolveReducedMotion(systemReducedMotion, reducedMotion);
  const value = useMemo(
    () => themeValue(scheme, resolved, lessMotion, preferOpaque, requestedGlass),
    [scheme, resolved, lessMotion, preferOpaque, requestedGlass],
  );
  return createElement(ThemeContext.Provider, { value }, children);
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export function useTokens(): DesignTokens {
  return useContext(ThemeContext).tokens;
}

/**
 * Reduced motion for one component: the theme's value, or more reduction when the component asks
 * for it. A local `false` cannot bring motion back that the system or the app turned off.
 */
export function reducedMotionFor(theme: Pick<Theme, "reducedMotion">, local?: boolean) {
  return theme.reducedMotion || local === true;
}

// AnimationCurve's numeric members, kept as a type import so the theme does not load the renderer.
const curves = { linear: 0, easeIn: 1, easeOut: 2, easeInOut: 3 } as const satisfies Record<
  MotionEasing,
  AnimationCurve
>;

/** The `View.animate` curve for an easing token, e.g. `motionCurve(tokens.motion.easing.enter)`. */
export function motionCurve(easing: MotionEasing): AnimationCurve {
  return curves[easing];
}

/** A duration that collapses to zero when the person asks for reduced motion. */
export function motionDuration(theme: Theme, speed: keyof DesignTokens["motion"]["duration"]) {
  return theme.reducedMotion ? 0 : theme.tokens.motion.duration[speed];
}
