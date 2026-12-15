import { memo, useMemo, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { BusyIndicatorHost } from "../../native/actions/busy-indicator";
import { Icon } from "../../native/icon";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
} from "../../parts";
import { useTheme } from "../../theme";
import { PressSurface } from "../pressable-feedback/press-surface";
import type { ButtonState } from "./primitive";
import {
  buttonMaterial,
  buttonStyles,
  type ButtonPart,
  type ButtonSize,
  type ButtonStyles,
  type ButtonVariant,
} from "./styles";
import { useButtonControl, type ButtonControl } from "./use-button";

export type ButtonProps = Pick<SharedViewProps, "layout"> &
  ButtonControl & {
    hint?: string;
    variant?: ButtonVariant;
    size?: ButtonSize;
    /** Stretches across its container. */
    fullWidth?: boolean;
    /** SF Symbol drawn before the label. The busy spinner takes its place. */
    icon?: string;
    /** SF Symbol drawn after the label, such as `chevron.right`. */
    trailingIcon?: string;
    /** Spoken after the name while busy, e.g. "Saving". The visible label does not change. */
    busyLabel?: string;
    styles?: ButtonStyles;
    children?: ReactNode;
  };

type ButtonInstance = {
  style: PartStyleResolver<ButtonPart>;
  state: ButtonState;
  label: string;
  reducedMotion: boolean;
};

const parts = createParts<ButtonPart, ButtonInstance>("Button");

/** Resolve a part's style inside `Button.Root`, e.g. for a custom child with `part="label"`. */
export function useButtonPart(props: PartProps<ButtonPart>, defaultPart: ButtonPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  variant = "primary",
  size = "md",
  fullWidth = false,
  hint,
  icon,
  trailingIcon,
  busyLabel,
  styles,
  layout,
  children,
  ...control
}: ButtonProps) {
  const { tokens, reducedMotion } = useTheme();
  const { state, onNativePress } = useButtonControl("Button", control, variant);
  const { context, style } = usePartStyles(tokens, variant, size, state, buttonStyles, styles, "button");
  const { label } = control;
  const instance = useMemo(
    () => ({ style, state: context.state, label, reducedMotion }),
    [style, context.state, label, reducedMotion],
  );
  const root = style("root");
  const { surface, opacity } = useMemo(() => {
    const { opacity, ...rest } = root.style ?? {};
    return { surface: { layout: root.layout, style: rest }, opacity };
  }, [root]);
  const material = useMemo(() => buttonMaterial(tokens.colors, variant), [tokens, variant]);
  // The content colour tints the fill under the finger, so every variant changes visibly.
  const pressedTint = style("label").text?.color;
  const hostLayout = fullWidth ? { alignSelf: "stretch" as const, ...layout } : layout;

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
        opacity={opacity}
        layout={hostLayout}
        onPress={onNativePress}
      >
        {children ?? (
          <>
            {icon ? <Leading symbol={icon} /> : <BusyIndicator />}
            <Label />
            {trailingIcon ? <Trailing symbol={trailingIcon} /> : null}
          </>
        )}
      </PressSurface>
    </parts.Provider>
  );
}

type GlyphProps = PartProps<ButtonPart> & {
  /** SF Symbol name. */
  symbol?: string;
  /** Image used on Android and when the symbol is missing. */
  fallback?: ImageLoader;
  /** Custom content instead of the symbol. */
  children?: ReactNode;
};

function Glyph({ slot, symbol, fallback, children, ...props }: GlyphProps & { slot: ButtonPart }) {
  const { instance, part } = parts.usePart(props, slot);
  const { layout, style, text } = instance.style(part);
  const size = text?.fontSize ?? 17;
  // The leading slot holds the spinner while busy, so the label never moves.
  const busy = slot === "leading" && instance.state.busy;
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{ minWidth: size, height: size, ...layout }}
      style={style}
    >
      {busy ? (
        <BusyIndicatorHost color={text?.color} diameter={size} animating={!instance.reducedMotion} />
      ) : (
        (children ?? (symbol ? <Icon symbol={symbol} fallback={fallback} size={size} color={text?.color} resizeMode="contain" /> : null))
      )}
    </View>
  );
}

/** A glyph before the label. While busy it shows the spinner in the same place. */
const Leading = memo(function Leading(props: GlyphProps) {
  return <Glyph slot="leading" {...props} />;
});

/** A glyph after the label. */
const Trailing = memo(function Trailing(props: GlyphProps) {
  return <Glyph slot="trailing" {...props} />;
});

/** The visible title. It defaults to the root's `label`, which is also the spoken name. */
const Label = memo(function Label({
  children,
  ...props
}: PartProps<ButtonPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const { layout, style, text } = instance.style(part);
  return (
    <Text layout={layout} style={style} {...text}>
      {children ?? instance.label}
    </Text>
  );
});

/** The platform spinner, shown only while busy. Use it when the button has no leading glyph. */
const BusyIndicator = memo(function BusyIndicator({
  children,
  ...props
}: PartProps<ButtonPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "busyIndicator");
  if (!instance.state.busy) return null;
  const { layout, style, text } = instance.style(part);
  const size = text?.fontSize ?? 17;
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{ minWidth: size, height: size, ...layout }}
      style={style}
    >
      {children ?? (
        <BusyIndicatorHost color={text?.color} diameter={size} animating={!instance.reducedMotion} />
      )}
    </View>
  );
});

export const Button = { Root, Leading, Label, Trailing, BusyIndicator };
