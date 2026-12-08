import { processColor, type ColorValue } from "nitro-ui-renderer";

export function mixSelectionColors(base: ColorValue, tint: ColorValue, amount: number) {
  const from = processColor(base);
  const to = processColor(tint);
  return (
    [24, 16, 8, 0].reduce((color, shift) => {
      const start = (from >>> shift) & 0xff;
      const end = (to >>> shift) & 0xff;
      return (color << 8) | Math.round(start + (end - start) * amount);
    }, 0) >>> 0
  );
}
