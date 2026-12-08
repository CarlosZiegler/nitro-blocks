export function contrast(foreground: string, background: string): number {
  const channel = (hex: string, offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (hex: string) => {
    const normalized = hex.replace("#", "");
    return (
      0.2126 * channel(normalized, 0) +
      0.7152 * channel(normalized, 2) +
      0.0722 * channel(normalized, 4)
    );
  };
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}
