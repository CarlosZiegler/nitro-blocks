import { memo, useMemo, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { BusyIndicatorHost } from "../../native/actions/busy-indicator";
import { Icon as SymbolIcon } from "../../native/icon";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
} from "../../parts";
import { useTheme } from "../../theme";
import { useButtonControl, type ButtonControl } from "../button/use-button";
import { PressSurface, type SurfaceMaterial } from "../pressable-feedback/press-surface";
import type { PressFeedback } from "../pressable-feedback/primitive";
import type { IconButtonShape, IconButtonState } from "./primitive";
import {
  iconButtonMaterial,
  iconButtonStyles,
  type IconButtonPart,
  type IconButtonSize,
  type IconButtonStyles,
  type IconButtonVariant,
} from "./styles";

/**
 * An SF Symbol name, custom content, or a function that draws the glyph in the variant's color at
 * the size's glyph width.
 */
export type IconButtonGlyph =
  | ReactNode
  | ((glyph: { color: string; size: number }) => ReactNode);

export type IconButtonProps = Pick<SharedViewProps, "layout"> &
  // `label` is the only name the control has: the glyph is decorative.
  ButtonControl & {
    hint?: string;
    variant?: IconButtonVariant;
    size?: IconButtonSize;
    shape?: IconButtonShape;
    /** Spoken after the name while busy, e.g. "Refreshing". */
    busyLabel?: string;
    /** Image used on Android and when a symbol name is missing. */
    iconFallback?: ImageLoader;
    styles?: IconButtonStyles;
  } & ({ icon: IconButtonGlyph; children?: never } | { icon?: never; children: ReactNode });

type IconInstance = {
  style: PartStyleResolver<IconButtonPart>;
  state: IconButtonState;
  icon?: IconButtonGlyph;
  iconFallback?: ImageLoader;
  reducedMotion: boolean;
};

const parts = createParts<IconButtonPart, IconInstance>("IconButton");

/** Resolve a part's style inside `IconButton.Root`. */
export function useIconButtonPart(props: PartProps<IconButtonPart>, defaultPart: IconButtonPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

type IconButtonBase = Omit<IconButtonProps, "variant" | "styles">;

/** What a preset decides: its variant names, default styles, material and press look. */
export type IconButtonPreset<Variant extends string> = {
  /** The agent's component name. */
  component: string;
  variant: Variant;
  defaults: PartStyles<IconButtonPart, Variant, IconButtonSize, IconButtonState>;
  styles?: PartStyles<IconButtonPart, Variant, IconButtonSize, IconButtonState>;
  material?: SurfaceMaterial;
  feedback: PressFeedback;
};

/** The shared body of IconButton and its presets (CloseButton, FloatingActionButton). */
export function IconButtonView<Variant extends string>({
  component,
  variant,
  defaults,
  styles,
  material,
  feedback,
  size = "md",
  shape = "circle",
  hint,
  busyLabel,
  iconFallback,
  layout,
  icon,
  children,
  ...control
}: IconButtonBase & IconButtonPreset<Variant>) {
  const { tokens, reducedMotion } = useTheme();
  const { state, onNativePress } = useButtonControl(component, control, variant);
  const { context, style } = usePartStyles(
    tokens,
    variant,
    size,
    { ...state, shape },
    defaults,
    styles, component === "CloseButton" ? "closeButton" : "iconButton",
  );
  const instance = useMemo(
    () => ({ style, state: context.state, icon, iconFallback, reducedMotion }),
    [style, context.state, icon, iconFallback, reducedMotion],
  );
  const root = style("root");
  const { surface, opacity } = useMemo(() => {
    const { opacity, ...rest } = root.style ?? {};
    return { surface: { layout: root.layout, style: rest }, opacity };
  }, [root]);
  const pressedTint = style("icon").text?.color;

  return (
    <parts.Provider instance={instance}>
      <PressSurface
        role="button"
        label={control.label}
        hint={hint}
        disabled={state.disabled || state.busy}
        busy={state.busy}
        busyLabel={busyLabel}
        feedback={feedback}
        pressedTint={pressedTint}
        surface={surface}
        material={material}
        opacity={opacity}
        layout={layout}
        onPress={onNativePress}
      >
        {children ?? (
          <>
            <Icon />
            <BusyIndicator />
          </>
        )}
      </PressSurface>
    </parts.Provider>
  );
}

function Root({ variant = "tertiary", ...props }: IconButtonProps) {
  const { tokens } = useTheme();
  const material = useMemo(() => iconButtonMaterial(tokens.colors, variant), [tokens, variant]);
  return (
    <IconButtonView
      component="IconButton"
      variant={variant}
      defaults={iconButtonStyles}
      material={material}
      feedback="scale"
      {...props}
    />
  );
}

/** Draws a glyph from a symbol name, an element or a drawing function. */
export function renderGlyph(
  glyph: IconButtonGlyph | undefined,
  color: string,
  size: number,
  fallback?: ImageLoader,
) {
  if (typeof glyph === "string") {
    return <SymbolIcon symbol={glyph} fallback={fallback} size={size} color={color} resizeMode="contain" />;
  }
  return typeof glyph === "function" ? glyph({ color, size }) : glyph;
}

/** The decorative glyph. It defaults to the root's `icon` and hides while busy. */
const Icon = memo(function Icon({
  children,
  ...props
}: PartProps<IconButtonPart> & { children?: IconButtonGlyph }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, style, text } = instance.style(part);
  const color = String(text?.color ?? "");
  return (
    <View isUserInteractionEnabled={false} layout={layout} style={style}>
      {renderGlyph(children ?? instance.icon, color, text?.fontSize ?? 19, instance.iconFallback)}
    </View>
  );
});

/** Covers the glyph with the platform spinner, or with `children`, while the control is busy. */
const BusyIndicator = memo(function BusyIndicator({
  children,
  ...props
}: PartProps<IconButtonPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "busyIndicator");
  if (!instance.state.busy) return null;
  const { layout, style, text } = instance.style(part);
  return (
    <View isUserInteractionEnabled={false} layout={layout} style={style}>
      {children ?? (
        <BusyIndicatorHost
          color={text?.color}
          diameter={text?.fontSize}
          animating={!instance.reducedMotion}
        />
      )}
    </View>
  );
});

export const IconButton = { Root, Icon, BusyIndicator };
