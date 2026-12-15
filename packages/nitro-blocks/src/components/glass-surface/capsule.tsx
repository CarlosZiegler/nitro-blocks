import { createContext, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { MaterialView } from "../../native/material";
import { useTheme } from "../../theme";
import type { ToolbarVariant } from "./primitive";

/** True inside a capsule that already draws the material (a group, or the whole bar). */
export const CapsuleContext = createContext(false);

/**
 * One piece of chrome material: Liquid Glass when the theme draws it, otherwise the opaque token
 * fallback (`overlay` with a `border`, or the accent fill for a prominent action). `solid` is always
 * opaque.
 */
export function Capsule({
  variant,
  prominent = false,
  interactive = false,
  layout,
  style,
  children,
}: Pick<SharedViewProps, "layout" | "style"> & {
  variant: ToolbarVariant;
  prominent?: boolean;
  interactive?: boolean;
  children?: ReactNode;
}) {
  const { colors } = useTheme().tokens;
  if (variant === "solid") {
    return (
      <View
        layout={prominent ? layout : { borderWidth: 1, ...layout }}
        style={{
          background: prominent ? colors.accent : colors.overlay,
          borderColor: prominent ? undefined : colors.border,
          ...style,
        }}
      >
        {children}
      </View>
    );
  }
  return (
    <MaterialView
      effect={variant}
      interactive={interactive}
      tint={prominent ? colors.accent : undefined}
      layout={layout}
      style={style}
    >
      {children}
    </MaterialView>
  );
}
