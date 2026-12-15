import { memo, useMemo, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { Icon as SymbolIcon } from "../../native/icon";
import { MaterialGroup } from "../../native/material";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { PressSurface } from "../pressable-feedback/press-surface";
import {
  toggleButtonGroupStyles,
  toggleButtonStyles,
  toggleMaterial,
  type ToggleButtonPart,
  type ToggleButtonGroupStyles,
  type ToggleButtonSize,
  type ToggleButtonStyles,
  type ToggleButtonVariant,
} from "./styles";
import { useToggleButton, type ToggleButtonControl } from "./use-toggle-button";
import { ToggleGroupContext, useToggleGroup, type ToggleGroupControl } from "./use-toggle-group";

export type ToggleButtonProps = Pick<SharedViewProps, "layout"> &
  ToggleButtonControl & {
    hint?: string;
    /** Defaults to the group's variant, or `default`. */
    variant?: ToggleButtonVariant;
    /** Defaults to the group's size, or `md`. */
    size?: ToggleButtonSize;
    /** SF Symbol drawn before the label. */
    icon?: string;
    /** Image used on Android and when the symbol is missing. */
    iconFallback?: ImageLoader;
    /** Shows only the icon. `label` stays the spoken name. */
    iconOnly?: boolean;
    styles?: ToggleButtonStyles;
    children?: ReactNode;
  };

export type ToggleButtonGroupProps = Pick<SharedViewProps, "layout"> &
  ToggleGroupControl & {
    /** The items' default variant. `glass` merges nearby glass items. */
    variant?: ToggleButtonVariant;
    size?: ToggleButtonSize;
    styles?: ToggleButtonGroupStyles;
    children: ReactNode;
  };

type ToggleInstance = {
  style: PartStyleResolver<ToggleButtonPart>;
  label: string;
  icon?: string;
  iconFallback?: ImageLoader;
};
const parts = createParts<ToggleButtonPart, ToggleInstance>("ToggleButton");

/** Resolve a part's style inside `ToggleButton.Root`. */
export function useToggleButtonPart(props: PartProps<ToggleButtonPart>, defaultPart: ToggleButtonPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  variant,
  size,
  hint,
  icon,
  iconFallback,
  iconOnly = false,
  styles,
  layout,
  children,
  ...control
}: ToggleButtonProps) {
  const { tokens } = useTheme();
  const { pressed, disabled, onNativePress, group } = useToggleButton(control);
  const look = variant ?? group?.variant ?? "default";
  const scale = size ?? group?.size ?? "md";
  const { style } = usePartStyles(
    tokens,
    look,
    scale,
    { disabled, pressed, iconOnly },
    toggleButtonStyles,
    styles, "toggleButton",
  );
  const { label } = control;
  const instance = useMemo(() => ({ style, label, icon, iconFallback }), [style, label, icon, iconFallback]);
  const root = style("root");
  const { surface, opacity } = useMemo(() => {
    const { opacity, ...rest } = root.style ?? {};
    return { surface: { layout: root.layout, style: rest }, opacity };
  }, [root]);
  const material = useMemo(() => toggleMaterial(tokens.colors, look, pressed), [tokens, look, pressed]);
  const pressedTint = style(iconOnly ? "icon" : "label").text?.color;

  return (
    <parts.Provider instance={instance}>
      <PressSurface
        role="button"
        label={label}
        hint={hint}
        selected={pressed}
        disabled={disabled}
        feedback="scale"
        pressedTint={pressedTint}
        surface={surface}
        material={material}
        opacity={opacity}
        layout={layout}
        onPress={onNativePress}
      >
        {children ?? (
          <>
            {icon ? <Icon /> : null}
            {iconOnly ? null : <Label />}
          </>
        )}
      </PressSurface>
    </parts.Provider>
  );
}

/** Items in a row that share one value: one pressed item, or any number of them. */
function Group({ variant = "default", size = "md", layout, styles, children, ...control }: ToggleButtonGroupProps) {
  const { tokens } = useTheme();
  const context = useToggleGroup(control, variant, size);
  const { style } = usePartStyles(
    tokens,
    variant,
    size,
    { disabled: context.disabled, value: context.value },
    toggleButtonGroupStyles,
    styles, "toggleButtonGroup",
  );
  const group = style("group");
  const { alignItems, justifyContent, flexDirection, flexWrap, gap, rowGap, columnGap, ...outerLayout } = {
    ...group.layout,
    ...layout,
  };
  const itemLayout = {
    flexGrow: 1,
    flexShrink: 1,
    alignItems,
    justifyContent,
    flexDirection,
    flexWrap,
    gap,
    rowGap,
    columnGap,
  };
  return (
    <ToggleGroupContext.Provider value={context}>
      <Semantics role="group" label={control.label} layout={outerLayout} style={group.style}>
        {variant === "glass" ? (
          <MaterialGroup spacing={tokens.spacing.sm} layout={itemLayout}>
            {children}
          </MaterialGroup>
        ) : (
          <View layout={itemLayout}>{children}</View>
        )}
      </Semantics>
    </ToggleGroupContext.Provider>
  );
}

/** The glyph, from the root's `icon` or a `symbol`. */
const Icon = memo(function Icon({
  symbol,
  fallback,
  ...props
}: PartProps<ToggleButtonPart> & { symbol?: string; fallback?: ImageLoader }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, style, text } = instance.style(part);
  const name = symbol ?? instance.icon;
  return (
    <View isUserInteractionEnabled={false} layout={layout} style={style}>
      {name ? (
        <SymbolIcon
          symbol={name}
          fallback={fallback ?? instance.iconFallback}
          size={text?.fontSize}
          color={text?.color}
          resizeMode="contain"
        />
      ) : null}
    </View>
  );
});

/** The visible title. It defaults to the root's `label`. */
const Label = memo(function Label({ children, ...props }: PartProps<ToggleButtonPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const { layout, style, text } = instance.style(part);
  return (
    <Text layout={layout} style={style} {...text}>
      {children ?? instance.label}
    </Text>
  );
});

export const ToggleButton = { Root, Group, Icon, Label };
