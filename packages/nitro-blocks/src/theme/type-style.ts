import { defaultTokens, type FontFamily, type FontWeight, type TextVariant, type ThemeTokens } from "./tokens";

const fallbackWeights: Record<FontWeight, readonly FontWeight[]> = {
  regular: ["medium", "semibold", "bold"],
  medium: ["regular", "semibold", "bold"],
  semibold: ["bold", "medium", "regular"],
  bold: ["semibold", "medium", "regular"],
};

function familyFace(family: FontFamily | undefined, weight: FontWeight) {
  if (family === undefined) return undefined;
  const exact = family[weight];
  if (exact !== undefined) return exact;
  for (const candidate of fallbackWeights[weight]) {
    const face = family[candidate];
    if (face != null) return face;
  }
  return undefined;
}

/** Text props for a typographic role, ready to spread on NitroUI Text or a kit part. */
export function textStyle(tokens: ThemeTokens, variant: TextVariant, color?: string, weight?: FontWeight) {
  const role = tokens.text[variant];
  const fontWeight = weight ?? role.fontWeight;
  const heading = variant === "largeTitle" || variant === "title1" || variant === "title2" || variant === "title3";
  const family = (heading ? tokens.fontFamilies?.heading : undefined) ?? tokens.fontFamilies?.body;
  const font = role.font === undefined ? familyFace(family, fontWeight) : role.font;
  return {
    fontSize: role.fontSize,
    lineHeight: role.lineHeight,
    fontWeight,
    color: color ?? tokens.colors.foreground,
    ...(font ? { font } : {}),
  };
}


/** Native Android buttons keep their platform typeface until the style requests a different one. */
export function nativeLabelStyle(tokens: ThemeTokens, variant: TextVariant, os: string, color?: string) {
  const appearance = textStyle(tokens, variant, color);
  if (os !== "android" || appearance.font || appearance.fontWeight !== defaultTokens.light.text[variant].fontWeight) {
    return appearance;
  }
  return { ...appearance, fontWeight: undefined };
}
