import { memo, useMemo, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { BusyIndicatorHost } from "../../native/actions/busy-indicator";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { useButtonControl, type ButtonControl } from "../button/use-button";
import { renderGlyph, type IconButtonGlyph } from "../icon-button/icon-button";
import { PressSurface } from "../pressable-feedback/press-surface";
import type { FloatingActionButtonState } from "./primitive";
import {
  fabMaterial,
  floatingActionButtonStyles,
  type FloatingActionButtonPart,
  type FloatingActionButtonSize,
  type FloatingActionButtonStyles,
  type FloatingActionButtonVariant,
} from "./styles";

export type FloatingActionButtonProps = Pick<SharedViewProps, "layout"> &
  ButtonControl & {
    /** An SF Symbol name, an element or a drawing function. The glyph is decorative. */
    icon: IconButtonGlyph;
    /** Image used on Android and when a symbol name is missing. */
    iconFallback?: ImageLoader;
    /** Shows `label` beside the glyph in a capsule. */
    extended?: boolean;
    /** Defaults to `glass-prominent`, accent-tinted glass with a solid accent fallback. */
    variant?: FloatingActionButtonVariant;
    size?: FloatingActionButtonSize;
    hint?: string;
    busyLabel?: string;
    styles?: FloatingActionButtonStyles;
    children?: ReactNode;
  };

type FabInstance = {
  style: PartStyleResolver<FloatingActionButtonPart>;
  state: FloatingActionButtonState;
  label: string;
  icon: IconButtonGlyph;
  iconFallback?: ImageLoader;
  reducedMotion: boolean;
};
const parts = createParts<FloatingActionButtonPart, FabInstance>("FloatingActionButton");

/** Resolve a part's style inside `FloatingActionButton.Root`. */
export function useFloatingActionButtonPart(
  props: PartProps<FloatingActionButtonPart>,
  defaultPart: FloatingActionButtonPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

/** The screen's primary floating action. Position it yourself, e.g. absolute above the tab bar. */
function Root({
  variant = "glass-prominent",
  size = "md",
  extended = false,
  icon,
  iconFallback,
  hint,
  busyLabel,
  styles,
  layout,
  children,
  haptic = "medium",
  ...control
}: FloatingActionButtonProps) {
  const { tokens, reducedMotion } = useTheme();
  const { state, onNativePress } = useButtonControl("FloatingActionButton", { ...control, haptic });
  const { context, style } = usePartStyles(
    tokens,
    variant,
    size,
    { ...state, extended },
    floatingActionButtonStyles,
    styles, "floatingActionButton",
  );
  const { label } = control;
  const instance = useMemo(
    () => ({ style, state: context.state, label, icon, iconFallback, reducedMotion }),
    [style, context.state, label, icon, iconFallback, reducedMotion],
  );
  const root = style("root");
  const { surface, opacity } = useMemo(() => {
    const { opacity, ...rest } = root.style ?? {};
    return { surface: { layout: root.layout, style: rest }, opacity };
  }, [root]);
  const material = useMemo(() => fabMaterial(tokens.colors, variant), [tokens, variant]);
  const pressedTint = style("icon").text?.color;

  return (
    <parts.Provider instance={instance}>
      <PressSurface
        role="button"
        label={label}
        hint={hint}
        disabled={state.disabled || state.busy}
        busy={state.busy}
        busyLabel={busyLabel}
        feedback="scale"
        pressedTint={pressedTint}
        surface={surface}
        material={material}
        shadow={tokens.shadow.overlay}
        opacity={opacity}
        layout={layout}
        onPress={onNativePress}
      >
        {children ?? (
          <>
            <Icon />
            {extended ? <Label /> : null}
          </>
        )}
      </PressSurface>
    </parts.Provider>
  );
}

/** The glyph in a fixed box. While busy the spinner covers it, so the shape never changes. */
const Icon = memo(function Icon({
  children,
  ...props
}: PartProps<FloatingActionButtonPart> & { children?: IconButtonGlyph }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, style, text } = instance.style(part);
  const size = text?.fontSize ?? 24;
  return (
    <View isUserInteractionEnabled={false} layout={{ width: size, height: size }}>
      <View layout={{ width: size, height: size, ...layout }} style={style}>
        {renderGlyph(children ?? instance.icon, String(text?.color ?? ""), size, instance.iconFallback)}
      </View>
      <BusyIndicator />
    </View>
  );
});

/** The visible text of an extended button. It defaults to the root's `label`. */
const Label = memo(function Label({
  children,
  ...props
}: PartProps<FloatingActionButtonPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const { layout, style, text } = instance.style(part);
  return (
    <Text layout={layout} style={style} {...text}>
      {children ?? instance.label}
    </Text>
  );
});

function BusyIndicator() {
  const { instance } = parts.usePart({}, "busyIndicator");
  if (!instance.state.busy) return null;
  const { layout, style, text } = instance.style("busyIndicator");
  return (
    <View isUserInteractionEnabled={false} layout={layout} style={style}>
      <BusyIndicatorHost color={text?.color} diameter={text?.fontSize} animating={!instance.reducedMotion} />
    </View>
  );
}

export const FloatingActionButton = { Root, Icon, Label };
