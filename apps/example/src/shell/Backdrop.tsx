import type { ReactNode } from "react";
import { View } from "nitro-ui-renderer";
import { useTheme } from "nitro-blocks/theme";

const gradients = {
  light: ["#B7DEFF", "#87C3EF", "#A9B6F7", "#B6E9EB"],
  dark: ["#102A4E", "#263975", "#234E74", "#145250"],
};

/** A vivid stand-in for photos and maps, so glass has something to refract. */
export function Backdrop({ children, height }: { children?: ReactNode; height?: number }) {
  const { tokens, scheme } = useTheme();
  return (
    <View
      layout={{
        minHeight: height ?? 180,
        padding: tokens.spacing.lg,
        gap: tokens.spacing.md,
        justifyContent: "center",
      }}
      style={{
        cornerRadius: tokens.radius.card,
        cornerCurve: "continuous",
        background: {
          type: "linear-gradient",
          colors: gradients[scheme],
          start: { x: 0, y: 0 },
          end: { x: 1, y: 1 },
        },
      }}
    >
      {children}
    </View>
  );
}
