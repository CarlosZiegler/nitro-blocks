import { memo, useMemo } from "react";
import { Text as NativeText, type SharedViewProps } from "nitro-ui-renderer";
import { Semantics } from "../../native/semantics";
import { usePartStyles, type PartStyles } from "../../parts";
import { useTheme, type FontWeight, type TextVariant } from "../../theme";
import { resolveTextProps, textPrimitive, type TextAlign, type TextColor, type TextState } from "./primitive";

export type TextPart = (typeof textPrimitive.parts)[number];
/** Text has one size; the type scale is its variant. */
export type TextSize = "md";
export type TextStyles = PartStyles<TextPart, TextVariant, TextSize, TextState>;

export type TextProps = Pick<SharedViewProps, "layout"> & {
  /** A step of the type scale. Defaults to `body`. */
  variant?: TextVariant;
  /** A semantic color token. Defaults to `foreground`. */
  color?: TextColor;
  /** Overrides the variant's weight. */
  weight?: FontWeight;
  align?: TextAlign;
  /** Truncates after this many lines. Omit for no limit. */
  numberOfLines?: number;
  /** Marks the text as a heading so VoiceOver can jump between sections. */
  heading?: boolean;
  styles?: TextStyles;
  children?: string | string[];
};

const defaults: TextStyles = {
  root: ({ tokens, variant, state }) => ({ text: resolveTextProps(tokens, variant, state) }),
};

/** The text of `children`, read as one heading. */
function spoken(children: string | string[] | undefined) {
  return Array.isArray(children) ? children.join("") : children;
}

function TextRoot({
  variant = "body",
  color = "foreground",
  weight,
  align,
  numberOfLines,
  heading = false,
  styles,
  layout,
  children,
}: TextProps) {
  const { tokens } = useTheme();
  const { style } = usePartStyles(
    tokens,
    variant,
    "md",
    { color, weight, align, numberOfLines },
    defaults,
    styles, "text",
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  if (!heading) {
    return (
      <NativeText layout={merged} style={root.style} {...root.text}>
        {children}
      </NativeText>
    );
  }
  return (
    <Semantics role="text" heading label={spoken(children)} layout={merged} style={root.style}>
      <NativeText {...root.text}>{children}</NativeText>
    </Semantics>
  );
}

const MemoText = memo(TextRoot);

/** Typography on the type scale with a semantic color. `Text.Root` is the same component. */
export const Text = Object.assign(MemoText, { Root: MemoText });
