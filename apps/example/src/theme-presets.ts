import { createTheme, themes } from "nitro-blocks/theme";
import atkinsonBold from "./assets/fonts/AtkinsonHyperlegible-Bold.ttf";
import atkinsonRegular from "./assets/fonts/AtkinsonHyperlegible-Regular.ttf";

export const themePresets = {
  slate: themes.slate,
  fintech: createTheme({
    base: themes.fintech,
    fontFamilies: { body: { regular: atkinsonRegular, semibold: atkinsonBold, bold: atkinsonBold } },
    text: { body: { fontSize: 18, lineHeight: 25 } },
  }),
  editorial: themes.editorial,
};

export type ThemePreset = keyof typeof themePresets;

export function isThemePreset(value: string | undefined): value is ThemePreset {
  return value !== undefined && Object.hasOwn(themePresets, value);
}
