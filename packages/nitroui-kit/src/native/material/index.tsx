import type { ReactNode } from "react";
import { isLiquidGlassSupported, LiquidGlassContainerView, LiquidGlassView } from "nitro-ui-glass";
import { View, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { useTheme } from "../../theme";

export type MaterialEffect = "regular" | "clear";

export type MaterialViewProps = Pick<
  SharedViewProps,
  "layout" | "style" | "gestureRecognizers" | "isUserInteractionEnabled"
> & {
  /** Liquid Glass effect when glass is drawn. */
  effect?: MaterialEffect;
  /**
   * The glass reacts to touch. Leave activation on the control inside. Reduced motion turns the
   * reaction off; the control keeps its own pressed state.
   */
  interactive?: boolean;
  /** Tints the glass, e.g. the accent for a prominent glass button. */
  tint?: ColorValue;
  /** The opaque fill used when glass is off, unsupported or transparency is reduced. */
  fallback?: { background: ColorValue; borderColor?: ColorValue };
  children?: ReactNode;
};

/**
 * Liquid Glass on iOS 26 and later, an opaque token surface everywhere else. The surface
 * carries no semantics or action; put a labeled control inside it.
 */
export function MaterialView({
  effect = "regular",
  interactive = false,
  tint,
  fallback,
  layout,
  style,
  children,
  ...rest
}: MaterialViewProps) {
  const { material, scheme, reducedMotion, tokens } = useTheme();
  const glass = material === "glass";
  const background = fallback?.background ?? tint ?? tokens.colors.overlay;
  const borderColor = fallback?.borderColor ?? (tint ? undefined : tokens.colors.border);
  const surfaceLayout = !glass && borderColor ? { borderWidth: 1, ...layout } : layout;
  const surfaceStyle = glass ? style : { background, borderColor, ...style };
  if (isLiquidGlassSupported) {
    // Switching the effect preserves the content view and any focus or state it holds.
    return (
      <LiquidGlassView
        effect={glass ? effect : "none"}
        interactive={glass && interactive && !reducedMotion}
        tintColor={glass ? tint : undefined}
        colorScheme={scheme}
        animated={glass && !reducedMotion}
        layout={surfaceLayout}
        style={surfaceStyle}
        {...rest}
      >
        {children}
      </LiquidGlassView>
    );
  }
  return <View layout={surfaceLayout} style={surfaceStyle} {...rest}>{children}</View>;
}

/** Merges nearby glass shapes into one material. A plain row when glass is not drawn. */
export function MaterialGroup({
  spacing = 16,
  layout,
  children,
}: {
  spacing?: number;
  layout?: SharedViewProps["layout"];
  children?: ReactNode;
}) {
  if (isLiquidGlassSupported) {
    return (
      <LiquidGlassContainerView spacing={spacing} layout={layout}>
        {children}
      </LiquidGlassContainerView>
    );
  }
  return <View layout={layout}>{children}</View>;
}
