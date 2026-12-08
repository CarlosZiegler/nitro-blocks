import { memo, useMemo } from "react";
import { Application, View, type SharedViewProps } from "nitro-ui-renderer";
import { withBoxShadow } from "../../native/layout/box-shadow";
import { usePartStyles, type PartStyles } from "../../parts";
import { useTheme, type RadiusToken, type SpacingToken } from "../../theme";
import {
  surfaceFill,
  surfacePrimitive,
  surfaceShadow,
  type SurfaceState,
  type SurfaceVariant,
} from "./primitive";

export type SurfacePart = (typeof surfacePrimitive.parts)[number];
export type SurfaceSize = "md";
export type SurfaceStyles = PartStyles<SurfacePart, SurfaceVariant, SurfaceSize, SurfaceState>;

export type SurfaceProps = Pick<SharedViewProps, "layout" | "children"> & {
  /** Elevation step: `surface`, `surfaceSecondary` or `surfaceTertiary`. Defaults to `default`. */
  variant?: SurfaceVariant;
  /** Casts `shadow.surface` in light mode. Dark mode separates surfaces by fill alone. */
  shadow?: boolean;
  /** Corner radius token. Defaults to `card`. */
  radius?: RadiusToken;
  /** Inner padding token. Defaults to `lg`. */
  padding?: SpacingToken;
  styles?: SurfaceStyles;
};

const defaults: SurfaceStyles = {
  root: ({ tokens, variant, state }) => ({
    layout: { padding: tokens.spacing[state.padding] },
    style: {
      background: surfaceFill(tokens, variant),
      cornerRadius: tokens.radius[state.radius],
      cornerCurve: "continuous",
    },
  }),
};

function SurfaceRoot({
  variant = "default",
  shadow = false,
  radius = "card",
  padding = "lg",
  styles,
  layout,
  children,
}: SurfaceProps) {
  const { tokens } = useTheme();
  const { style } = usePartStyles(tokens, variant, "md", { shadow, radius, padding }, defaults, styles, "surface");
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  const boxShadow = surfaceShadow(tokens, shadow);
  const viewStyle = useMemo(
    () => withBoxShadow(root.style, Application.supportsShadows, boxShadow),
    [root.style, boxShadow],
  );
  return (
    <View layout={merged} style={viewStyle}>
      {children}
    </View>
  );
}

const MemoSurface = memo(SurfaceRoot);

/** A themed container at one of three elevations. `Surface.Root` is the same component. */
export const Surface = Object.assign(MemoSurface, { Root: MemoSurface });
