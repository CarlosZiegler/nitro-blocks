import { createTheme } from "./create-theme";
import { baseThemes, type DesignTokens, type KitTheme } from "./tokens";

let fintech: KitTheme<DesignTokens> | undefined;
let editorial: KitTheme<DesignTokens> | undefined;

/** Presets build once, the first time they are used. */
export const themes = {
  slate: baseThemes.slate,
  ember: baseThemes.ember,
  get fintech() {
    return fintech ??= createTheme({
      light: {
        background: "#F0F7F2", surface: "#F9FFFA", surfaceSecondary: "#E6F3E9",
        surfaceTertiary: "#DCEDE1", default: "#DDEDE1",
        accent: "#076339", accentForeground: "#FFFFFF", accentSoft: "#DBF4E4",
        accentSoftForeground: "#084A2D", focus: "#076339", link: "#075E37",
      },
      dark: {
        background: "#0A140F", surface: "#112219", surfaceSecondary: "#192D22",
        surfaceTertiary: "#203729", default: "#223A2C", overlay: "#1C3024", fieldBackground: "#172A20",
        accent: "#6EE5A4", accentForeground: "#062515", accentSoft: "#143D29",
        accentSoftForeground: "#B1F7CF", focus: "#6EE5A4", link: "#9AF0BE",
      },
      text: { title2: { fontSize: 24, lineHeight: 30, fontWeight: "bold" } },
      radius: { control: 10, card: 16, pill: 12 },
      density: "compact",
      materials: { glass: false },
      motion: { duration: { pressIn: 0.065 }, spring: { snappy: { duration: 0.24 } } },
      components: {
        button: { variants: { primary: { root: { style: { cornerRadius: 10 } } } } },
      },
    });
  },
  get editorial() {
    return editorial ??= createTheme({
      base: baseThemes.ember,
      light: {
        background: "#FAF2E6", surface: "#FFF9F1", surfaceSecondary: "#F3E6D8",
        surfaceTertiary: "#ECDCCD", default: "#EFE0CE", fieldBackground: "#FFFAF3",
        accent: "#8C3A23", accentForeground: "#FFFFFF", accentSoft: "#F8E3D7",
        accentSoftForeground: "#73301B", focus: "#8C3A23", link: "#84321D",
      },
      dark: {
        background: "#1B120F", surface: "#281C17", surfaceSecondary: "#33251E",
        surfaceTertiary: "#3B2A22", default: "#3D2B23", fieldBackground: "#2B1F18",
        accent: "#FFAC8B", accentForeground: "#37160A", accentSoft: "#4D281C",
        accentSoftForeground: "#FFD1BE", focus: "#FFAC8B", link: "#FFBB9F",
      },
      density: "spacious",
      text: { title2: { fontSize: 26, lineHeight: 34 }, body: { fontSize: 17, lineHeight: 26 } },
      radius: { card: 7, control: 6, pill: 8 },
      motion: { spring: { snappy: { duration: 0.29, dampingRatio: 0.94 } } },
    });
  },
};
