import { memo, useMemo, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { Icon as SymbolIcon } from "../../native/icon";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { PressSurface } from "../pressable-feedback/press-surface";
import { isExternal } from "./primitive";
import {
  linkButtonStyles,
  type LinkButtonPart,
  type LinkButtonSize,
  type LinkButtonStyles,
} from "./styles";
import { useLinkButtonControl, type LinkButtonControl } from "./use-link-button";

export type LinkButtonProps = Pick<SharedViewProps, "layout"> &
  LinkButtonControl & {
    hint?: string;
    size?: LinkButtonSize;
    /** Shows `arrow.up.right` after the text. Defaults to on for `http(s)` destinations. */
    external?: boolean;
    styles?: LinkButtonStyles;
    children?: ReactNode;
  };

type LinkInstance = { style: PartStyleResolver<LinkButtonPart>; label: string };
const parts = createParts<LinkButtonPart, LinkInstance>("LinkButton");

/** Resolve a part's style inside `LinkButton.Root`. */
export function useLinkButtonPart(props: PartProps<LinkButtonPart>, defaultPart: LinkButtonPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({ size = "md", hint, external, styles, layout, children, ...control }: LinkButtonProps) {
  const { tokens } = useTheme();
  const { state, role, onNativePress } = useLinkButtonControl(control);
  const { style } = usePartStyles(tokens, "link", size, state, linkButtonStyles, styles, "linkButton");
  const { label } = control;
  const instance = useMemo(() => ({ style, label }), [style, label]);
  const root = style("root");
  const { surface, opacity } = useMemo(() => {
    const { opacity, ...rest } = root.style ?? {};
    return { surface: { layout: root.layout, style: rest }, opacity };
  }, [root]);

  return (
    <parts.Provider instance={instance}>
      <PressSurface
        role={role}
        label={label}
        hint={hint}
        disabled={state.disabled}
        feedback="opacity"
        surface={surface}
        opacity={opacity}
        layout={layout}
        onPress={onNativePress}
      >
        {children ?? (
          <>
            <Label />
            {isExternal(control.href, external) ? <Icon /> : null}
          </>
        )}
      </PressSurface>
    </parts.Provider>
  );
}

/** The visible text. It defaults to the root's `label`. */
const Label = memo(function Label({ children, ...props }: PartProps<LinkButtonPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const { layout, style, text } = instance.style(part);
  return (
    <Text layout={layout} style={style} {...text}>
      {children ?? instance.label}
    </Text>
  );
});

/** A trailing glyph, `arrow.up.right` by default. */
const Icon = memo(function Icon({
  symbol = "arrow.up.right",
  fallback,
  ...props
}: PartProps<LinkButtonPart> & { symbol?: string; fallback?: ImageLoader }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, style, text } = instance.style(part);
  return (
    <View isUserInteractionEnabled={false} layout={layout} style={style}>
      <SymbolIcon symbol={symbol} fallback={fallback} size={text?.fontSize} color={text?.color} resizeMode="contain" />
    </View>
  );
});

export const LinkButton = { Root, Label, Icon };
