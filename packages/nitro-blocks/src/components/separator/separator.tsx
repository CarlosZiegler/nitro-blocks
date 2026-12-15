import { memo, useMemo } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { hairlineWidth } from "../../native/layout/metrics";
import { usePartStyles, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import {
  resolveInset,
  separatorGeometry,
  separatorPrimitive,
  type SeparatorInset,
  type SeparatorOrientation,
  type SeparatorState,
  type SeparatorVariant,
} from "./primitive";

export type SeparatorPart = (typeof separatorPrimitive.parts)[number];
export type SeparatorSize = "md";
export type SeparatorStyles = PartStyles<SeparatorPart, SeparatorVariant, SeparatorSize, SeparatorState>;

export type SeparatorProps = Pick<SharedViewProps, "layout"> & {
  /** Defaults to `horizontal`. A vertical line stretches to its row's height. */
  orientation?: SeparatorOrientation;
  /** Defaults to `thin`, one device pixel. */
  variant?: SeparatorVariant;
  inset?: SeparatorInset;
  styles?: SeparatorStyles;
};

const defaults: SeparatorStyles = {
  root: ({ tokens, state }) => {
    const { layout, transform } = separatorGeometry(state);
    return { layout, style: { background: tokens.colors.separator, ...transform } };
  },
};

/** A decorative hairline. It is never an accessibility element. */
function SeparatorRoot({
  orientation = "horizontal",
  variant = "thin",
  inset,
  styles,
  layout,
}: SeparatorProps) {
  const { tokens } = useTheme();
  const thickness = variant === "thin" ? hairlineWidth() : 1;
  const { insetStart, insetEnd } = resolveInset(inset);
  const { style } = usePartStyles(
    tokens,
    variant,
    "md",
    { orientation, thickness, insetStart, insetEnd },
    defaults,
    styles, "separator",
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  return <View layout={merged} style={root.style} isUserInteractionEnabled={false} />;
}

const MemoSeparator = memo(SeparatorRoot);

/** A hairline between content. `Separator.Root` is the same component. */
export const Separator = Object.assign(MemoSeparator, { Root: MemoSeparator });
