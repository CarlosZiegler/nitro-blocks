import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { Semantics } from "../../native/semantics";
import { textStyle, useTheme } from "../../theme";
import {
  avatarGroupItemKey,
  avatarGroupLayout,
  avatarPixels,
  normalizeAvatarSize,
  type AvatarSizeInput,
  type AvatarVariant,
} from "./primitive";

export type AvatarGroupProps = Pick<SharedViewProps, "layout"> & {
  max?: number;
  size?: AvatarSizeInput;
  variant?: AvatarVariant;
  /** Spoken name for the people who did not fit, for example "3 more". */
  overflowLabel?: (count: number) => string;
  children?: ReactNode;
};

type SizedChild = { size?: AvatarSizeInput; variant?: AvatarVariant };

/** Overlapping faces. Extra people collapse into one overflow count. */
export function AvatarGroup({
  max = 3,
  size = "md",
  variant = "circle",
  overflowLabel,
  children,
  layout,
}: AvatarGroupProps) {
  const { tokens } = useTheme();
  const items = Children.toArray(children);
  const { visible, overflow } = avatarGroupLayout(items.length, max);
  const pixels = avatarPixels(normalizeAvatarSize(size));
  const overlap = Math.round(pixels * 0.28);
  const radius = variant === "circle" ? (pixels + 4) / 2 : Math.round(pixels * 0.25);
  const overflowVisual = overflow > 0 ? (
    <Text {...textStyle(tokens, pixels >= 64 ? "subheadline" : "caption1", tokens.colors.defaultForeground)}>
      {`+${overflow}`}
    </Text>
  ) : null;

  const face = (child: ReactNode, index: number) => {
    const sized = isValidElement(child)
      ? cloneElement(child as ReactElement<SizedChild>, {
          size: (child as ReactElement<SizedChild>).props.size ?? size,
          variant: (child as ReactElement<SizedChild>).props.variant ?? variant,
        })
      : child;
    const key = avatarGroupItemKey(isValidElement(child) ? child.key : null, index);
    return (
      <View
        key={key}
        layout={{ marginLeft: index === 0 ? 0 : -overlap, padding: 2 }}
        style={{ background: tokens.colors.surface, cornerRadius: radius }}
      >
        {sized}
      </View>
    );
  };

  return (
    <View layout={{ flexDirection: "row", alignItems: "center", ...layout }}>
      {items.slice(0, visible).map(face)}
      {overflow > 0 ? (
        <Semantics
          role="text"
          label={overflowLabel?.(overflow) ?? `${overflow} more`}
          layout={{
            marginLeft: visible === 0 ? 0 : -overlap,
            width: pixels + 4,
            height: pixels + 4,
            alignItems: "center",
            justifyContent: "center",
            padding: 2,
          }}
          style={{ background: tokens.colors.surface, cornerRadius: radius }}
        >
          <View
            layout={{
              width: pixels,
              height: pixels,
              alignItems: "center",
              justifyContent: "center",
            }}
            style={{ background: tokens.colors.default, cornerRadius: variant === "circle" ? pixels / 2 : radius }}
          >
            {Platform.OS === "android" ? (
              <Semantics accessibilityHidden>{overflowVisual}</Semantics>
            ) : overflowVisual}
          </View>
        </Semantics>
      ) : null}
    </View>
  );
}
