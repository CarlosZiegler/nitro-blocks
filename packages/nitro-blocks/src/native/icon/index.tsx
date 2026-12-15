import { memo } from "react";
import { Platform } from "nitro-ui-core";
import { Image, type ColorValue, type ImageProps, type SharedViewProps } from "nitro-ui-renderer";
import { ImageFactory, type Image as NativeImage, type ImageLoader } from "nitro-ui-renderer/hybrids";
import { androidGlyphName } from "./android-glyphs";
import { androidGlyphImages } from "./glyphs";

export { androidGlyphName, androidGlyphNames, type AndroidGlyphName } from "./android-glyphs";

const symbols = new Map<string, NativeImage | null>();

/** Load an SF Symbol once per process. Returns null when the symbol is missing or on Android. */
export function loadSymbol(name: string): NativeImage | null {
  if (Platform.OS !== "ios") return null;
  let image = symbols.get(name);
  if (image === undefined) {
    try {
      image = ImageFactory.loadFromSymbol(name);
    } catch {
      image = null;
    }
    symbols.set(name, image);
  }
  return image;
}

/**
 * The kit's Android stand-in for an SF Symbol, or `undefined` on iOS and for symbols the kit
 * doesn't draw. See `androidGlyphNames` for the set.
 */
export function loadAndroidGlyph(symbol: string): ImageLoader | undefined {
  if (Platform.OS !== "android") return undefined;
  const name = androidGlyphName(symbol);
  return name === undefined ? undefined : androidGlyphImages[name];
}

/** Whether `Icon` draws something for this symbol on the current platform without a `fallback`. */
export function hasIcon(symbol: string): boolean {
  return loadSymbol(symbol) !== null || loadAndroidGlyph(symbol) !== undefined;
}

export type IconProps = Pick<SharedViewProps, "layout"> & {
  /** SF Symbol name used on iOS. */
  symbol: string;
  /**
   * Image asset used when the symbol is missing, e.g. an imported `.svg`. On Android it wins over
   * the kit's own glyph for the symbol, and it is required for symbols the kit doesn't draw.
   */
  fallback?: ImageLoader;
  size?: number;
  color?: ColorValue;
  /** Use `contain` to fit a wide or tall glyph inside its square. */
  resizeMode?: ImageProps["resizeMode"];
};

/**
 * A decorative glyph. It has no accessible name: label the control that contains it.
 *
 * iOS draws the SF Symbol. Android draws `fallback`, then the kit's own glyph for the symbol
 * (chevrons, checkmark, close, clear, search, more and the other names in `androidGlyphNames`),
 * and renders nothing for a symbol it has no image for.
 */
export const Icon = memo(function Icon({ symbol, fallback, size = 20, color, layout, resizeMode }: IconProps) {
  const image = loadSymbol(symbol) ?? fallback ?? loadAndroidGlyph(symbol);
  if (!image) return null;
  return (
    <Image
      image={image}
      resizeMode={resizeMode}
      layout={{ width: size, height: size, ...layout }}
      style={{ tintColor: color }}
    />
  );
});
