import type { ColorValue, StyleProps } from "nitro-ui-renderer";

type ViewStyle = StyleProps<ColorValue>;

/** Strip both the default and any part override when the renderer cannot draw shadows. */
export function withBoxShadow(
  style: ViewStyle | undefined,
  supported: boolean,
  fallback?: ViewStyle["boxShadow"],
): ViewStyle | undefined {
  if (supported) return fallback === undefined ? style : { boxShadow: fallback, ...style };
  if (style === undefined || !("boxShadow" in style)) return style;
  const { boxShadow, ...rest } = style;
  return rest;
}
