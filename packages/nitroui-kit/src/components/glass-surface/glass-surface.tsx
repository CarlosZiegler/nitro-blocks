import { memo, useMemo } from "react";
import type { SharedViewProps } from "nitro-ui-renderer";
import { usePartStyles, type PartStyles } from "../../parts";
import { useTheme, type RadiusToken, type SpacingToken } from "../../theme";
import { Capsule } from "./capsule";
import { toolbarPaintsGlass, type GlassSurfaceState, type ToolbarVariant } from "./primitive";

export type GlassSurfaceStyles = PartStyles<"root", ToolbarVariant, "md", GlassSurfaceState>;

export type GlassSurfaceProps = Pick<SharedViewProps, "layout" | "children"> & {
  /** Defaults to `regular` glass. `solid` is always opaque. */
  variant?: ToolbarVariant;
  /** Corner radius token. Defaults to `card`. */
  radius?: RadiusToken;
  /** Inner padding token. Defaults to `lg`. */
  padding?: SpacingToken;
  /** The glass reacts to touch. Put the labeled control inside. */
  interactive?: boolean;
  styles?: GlassSurfaceStyles;
};

const defaults: GlassSurfaceStyles = {
  root: ({ tokens, state }) => ({
    layout: { padding: tokens.spacing[state.padding] },
    style: { cornerRadius: tokens.radius[state.radius], cornerCurve: "continuous" },
  }),
};

/**
 * A free-form piece of Liquid Glass for floating chrome (a player bar, a map control), with the
 * opaque token fallback. Keep body text off it: glass belongs to the navigation layer.
 */
function GlassSurfaceRoot({
  variant = "regular",
  radius = "card",
  padding = "lg",
  interactive = false,
  styles,
  layout,
  children,
}: GlassSurfaceProps) {
  const { tokens, material } = useTheme();
  const { style } = usePartStyles(
    tokens,
    variant,
    "md",
    { glass: toolbarPaintsGlass(variant, material), interactive, radius, padding },
    defaults,
    styles, "glassSurface",
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  return (
    <Capsule variant={variant} interactive={interactive} layout={merged} style={root.style}>
      {children}
    </Capsule>
  );
}

const MemoGlassSurface = memo(GlassSurfaceRoot);

/** `GlassSurface.Root` is the same component. */
export const GlassSurface = Object.assign(MemoGlassSurface, { Root: MemoGlassSurface });
