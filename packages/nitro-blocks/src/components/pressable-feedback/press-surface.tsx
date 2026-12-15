import { memo, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { View, type BoxShadow, type ColorValue } from "nitro-ui-renderer";
import { MaterialView, type MaterialEffect } from "../../native/material";
import { PressableHost, type PressableHostProps } from "../../native/actions/pressable-host";
import { joinHints, useSemanticsAugment } from "../../native/semantics/augment";
import type { NativePartStyle } from "../../parts";
import { useTheme } from "../../theme";
import { minimumTargetLength, surfaceFeedback, surfaceFlexGrow, type PressFeedback } from "./primitive";
import { usePressFeedback } from "./use-press-feedback";

const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

/** Liquid Glass behind the content, with the opaque surface drawn when glass is off. */
export type SurfaceMaterial = {
  effect?: MaterialEffect;
  tint?: ColorValue;
  fallback: { background: ColorValue; borderColor?: ColorValue };
};

export type PressSurfaceProps = Omit<PressableHostProps, "onPressedChange" | "style" | "children"> & {
  feedback: PressFeedback;
  /** The visible shape inside the touch target: fill, border, corners and the content layout. */
  surface: Pick<NativePartStyle, "layout" | "style">;
  /** Draws the surface as Liquid Glass. Live glass answers the touch itself, so the press look rests. */
  material?: SurfaceMaterial;
  /** Lifts an opaque surface off the content, e.g. a floating button. Glass casts its own. */
  shadow?: readonly BoxShadow[];
  /** The whole control's opacity at rest, e.g. the disabled dim. */
  opacity?: number;
  highlight?: Pick<NativePartStyle, "layout" | "style">;
  /**
   * Tints the surface with this colour while a `scale` press is held, so a solid fill visibly
   * changes under the finger. Pass the content colour of the variant: it lightens a dark fill and
   * darkens a light one. Reduced motion and live glass leave it out.
   */
  pressedTint?: ColorValue;
  children?: ReactNode;
};

/**
 * The shared body of every action: an accessible native touch target that owns the press, a
 * surface (solid, glass or fallback) and the native press animation.
 */
export const PressSurface = memo(function PressSurface({
  feedback,
  surface,
  material,
  shadow,
  opacity = 1,
  highlight,
  pressedTint,
  children,
  layout,
  minimumHitSize = 44,
  ...host
}: PressSurfaceProps) {
  const theme = useTheme();
  const liveGlass = material !== undefined && theme.material === "glass";
  const { interactive, look } = surfaceFeedback(
    feedback, liveGlass, theme.reducedMotion, Boolean(host.disabled || host.busy),
  );
  const tinted = look === "scale" && pressedTint !== undefined && !theme.reducedMotion;
  const { hostRef, highlightRef, onPressedChange } = usePressFeedback(look, opacity, tinted);
  // A wrapper such as a tooltip adds its text to the spoken hint of the control it describes.
  const augmented = useSemanticsAugment(true);
  const shape = surface.style;
  const corners = { cornerRadius: shape?.cornerRadius, cornerCurve: shape?.cornerCurve };
  const fallback = material?.fallback;
  const borderWidth = fallback?.borderColor ? { borderWidth: 1 } : undefined;
  const android = Platform.OS === "android";
  const fixedHeight = surface.layout?.height !== undefined;
  const hostLayout = android || fixedHeight
    ? {
        justifyContent: "center" as const,
        ...layout,
        ...(android && {
          minWidth: minimumTargetLength(layout?.minWidth, minimumHitSize),
          minHeight: minimumTargetLength(layout?.minHeight, minimumHitSize),
        }),
      }
    : layout;
  const surfaceLayout = {
    flexGrow: surfaceFlexGrow(android, layout, surface.layout),
    alignSelf: surface.layout?.width === undefined ? undefined : "center" as const,
    ...surface.layout,
  };
  const opaqueStyle = {
    ...(fallback && { background: fallback.background, borderColor: fallback.borderColor }),
    ...shape,
    boxShadow: shadow,
  };
  const overlay = look === "highlight" || tinted ? (
    <View
      ref={highlightRef}
      isUserInteractionEnabled={false}
      layout={{ ...fill, ...highlight?.layout }}
      style={{
        background: theme.tokens.colors.foreground,
        ...corners,
        ...highlight?.style,
        ...(tinted && { background: pressedTint }),
        opacity: 0,
      }}
    />
  ) : null;

  const element = (
    <PressableHost
      ref={hostRef}
      {...host}
      hint={augmented ? joinHints(host.hint, augmented.augment.hint) : host.hint}
      layout={hostLayout}
      minimumHitSize={minimumHitSize}
      style={{ opacity }}
      onPressedChange={onPressedChange}
    >
      {material && shadow !== undefined ? (
        <View
          layout={liveGlass ? surfaceLayout : { borderWidth: borderWidth?.borderWidth ?? 0, ...surfaceLayout }}
          style={liveGlass ? corners : opaqueStyle}
        >
          <MaterialView
            interactive={interactive}
            effect={material.effect}
            tint={material.tint}
            fallback={fallback}
            layout={fill}
            isUserInteractionEnabled={liveGlass}
            style={liveGlass ? corners : { opacity: 0 }}
          />
          {children}
          {overlay}
        </View>
      ) : material ? (
        <MaterialView
          interactive={interactive}
          effect={material.effect}
          tint={material.tint}
          fallback={fallback}
          layout={liveGlass ? surfaceLayout : { borderWidth: borderWidth?.borderWidth ?? 0, ...surfaceLayout }}
          style={liveGlass ? corners : opaqueStyle}
        >
          {children}
          {overlay}
        </MaterialView>
      ) : (
        <View layout={surfaceLayout} style={opaqueStyle}>
          {children}
          {overlay}
        </View>
      )}
    </PressableHost>
  );
  return augmented ? augmented.wrap(element) : element;
});
