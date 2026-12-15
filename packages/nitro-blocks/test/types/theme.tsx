import {
  ThemeProvider,
  createTheme,
  createTokens,
  themes,
  defaultTokens,
  resolveThemeTokens,
  useTokens,
  type ComponentTheme,
  type KitTheme,
  type MotionTokens,
  type ResolvedThemeTokens,
  type Scheme,
  type ThemeTokens,
} from "../../src/theme";

// A theme written against the shape before the motion intents: four durations, two springs'
// worth of fields, `pressedScale` and `pressedOpacity`, nothing else.
const legacyMotion: MotionTokens = {
  duration: { instant: 0, fast: 0.12, normal: 0.2, slow: 0.35 },
  spring: {
    snappy: { duration: 0.3, dampingRatio: 0.9 },
    smooth: { duration: 0.4, dampingRatio: 1 },
    bouncy: { duration: 0.5, dampingRatio: 0.7 },
  },
  pressedScale: 0.96,
  pressedOpacity: 0.7,
};

const legacyLight: ThemeTokens = {
  colors: defaultTokens.light.colors,
  spacing: defaultTokens.light.spacing,
  radius: defaultTokens.light.radius,
  text: defaultTokens.light.text,
  typography: { body: 16, caption: 13, headline: 17, title: 22, largeTitle: 34 },
  motion: legacyMotion,
  shadow: { none: [], surface: [], overlay: [] },
  control: { sm: 36, md: 44, lg: 52 },
  opacity: { disabled: 0.45, pressed: 0.6 },
};

const legacyThemes: Record<Scheme, ThemeTokens> = {
  light: legacyLight,
  dark: { ...defaultTokens.dark, motion: legacyMotion },
};

// Code that reads the original fields of its own theme keeps compiling.
export const legacyReads: number[] = [
  legacyLight.motion.duration.fast,
  legacyLight.motion.pressedOpacity,
  legacyLight.opacity.pressed,
];

export const app = (
  <ThemeProvider scheme="light" tokens={legacyThemes}>
    {null}
  </ThemeProvider>
);

// The built-in presets are resolved and still assignable where a `ThemeTokens` is expected.
export const preset: ThemeTokens = defaultTokens.light;

// Resolution fills every field the kit reads.
const resolved: ResolvedThemeTokens = resolveThemeTokens(legacyLight);
export const filled: number[] = [
  resolved.motion.duration.enter,
  resolved.motion.highlightOpacity,
  resolved.motion.enterOffset,
];
export const curve: string = resolved.motion.easing.enter;

export function useFilled(): number {
  return useTokens().motion.duration.stateChange;
}

// @ts-expect-error A theme as written may leave the intent durations out.
export const unresolved: number = legacyLight.motion.duration.enter;

const custom = createTheme({
  base: themes.editorial,
  light: { accent: "#075E37" },
  text: { body: { lineHeight: 24 } },
  motion: { spring: { smooth: { dampingRatio: 0.9 } } },
  schemes: { dark: { materials: { glass: false } } },
  components: {
    bottomActionBar: { variants: { dock: { price: { text: { variant: "title3" } } } } },
    button: {
      variants: { primary: { root: { layout: { paddingHorizontal: 12 } } } },
      sizes: { lg: { label: { text: { variant: "headline", fontWeight: "bold" } } } },
    },
    carousel: { parts: { viewport: { layout: { height: 260 } } } },
    choiceCard: { sizes: { lg: { item: { layout: { padding: 20 } } } } },
    imageViewer: { parts: { counter: { text: { variant: "caption1" } } } },
    pageIndicator: { variants: { stretch: { activeDot: { style: { background: "#075E37" } } } } },
    textField: { parts: { editor: { style: { cornerRadius: 6 } } } },
    timeline: { variants: { horizontal: { connector: { style: { background: "#075E37" } } } } },
  },
});

export const newApp = <ThemeProvider scheme="dark" theme={custom}>{null}</ThemeProvider>;
export const oldApp = <ThemeProvider scheme="dark" tokens={createTokens({ radius: { field: 8 } })}>{null}</ThemeProvider>;

createTheme({
  components: {
    // @ts-expect-error Variants have the component's literal names.
    button: { variants: { filled: {} } },
  },
});
createTheme({
  components: {
    // @ts-expect-error Part names come from the component.
    textField: { parts: { wrongPart: {} } },
  },
});
createTheme({
  // @ts-expect-error Chart palettes have six colors.
  chart: { series: ["#fff"] },
});
createTheme({
  // @ts-expect-error A font face has to come from a NitroUI font import.
  fontFamilies: { body: { regular: "Brand-Regular" } },
});


declare module "../../src/theme" {
  interface ComponentThemes {
    statusPill?: ComponentTheme<"label", "quiet", "md">;
  }
}

export const themeWithStatusPill: KitTheme = createTheme({
  components: {
    statusPill: { parts: { label: { text: { variant: "caption1" } } } },
  },
});
