import { memo, useMemo, useContext, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { Icon as Glyph, hasIcon } from "../../native/icon";
import { Semantics } from "../../native/semantics";
import type { PartProps } from "../../parts";
import { useTheme } from "../../theme";
import { Separator, type SeparatorStyles } from "../separator";
import { RowPositionContext, rowParts, SectionContext } from "./context";
import type { ListRowIconTint } from "./primitive";
import { dividerInset, type ListRowPart, type ListSectionPart } from "./styles";

/** Resolve a row part's style inside `ListRow.Root`, for custom children that opt in with `part`. */
export function useListRowPart(props: PartProps<ListRowPart>, defaultPart: ListRowPart) {
  const { instance, part } = rowParts.usePart(props, defaultPart);
  return instance.style(part);
}

/** Custom leading content, e.g. an avatar. Use `Icon` for the standard tile. */
export const Leading = memo(function Leading({
  children,
  ...props
}: PartProps<ListRowPart> & { children: ReactNode }) {
  const { layout, style } = useListRowPart(props, "leading");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
});

export function hasRowIcon(symbol: string, fallback?: ImageLoader): boolean {
  return fallback !== undefined || hasIcon(symbol);
}

/**
 * The leading tile: a colored rounded square with an SF Symbol, like iOS Settings. Renders nothing
 * when the symbol has no glyph on this platform and there is no `fallback`, instead of a blank tile.
 */
export const Icon = memo(function Icon({
  symbol,
  tint = "accent",
  fallback,
  ...props
}: PartProps<ListRowPart> & { symbol: string; tint?: ListRowIconTint; fallback?: ImageLoader }) {
  const { colors } = useTheme().tokens;
  const { layout, style, text } = useListRowPart(props, "icon");
  const fill = colors[tint];
  const tile = useMemo(() => ({ background: fill, ...style }), [fill, style]);
  if (!hasRowIcon(symbol, fallback)) return null;
  return (
    <View layout={layout} style={tile}>
      <Glyph symbol={symbol} fallback={fallback} size={text?.fontSize} color={colors[`${tint}Foreground`]} />
    </View>
  );
});

/** Stacks the title and description and takes the remaining width. */
export const Content = memo(function Content({
  children,
  ...props
}: PartProps<ListRowPart> & { children: ReactNode }) {
  const { layout, style } = useListRowPart(props, "content");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
});

function useTextPart(props: PartProps<ListRowPart>, part: ListRowPart) {
  const { text, ...view } = useListRowPart(props, part);
  return { ...view, ...text };
}

export const Title = memo(function Title({ children, ...props }: PartProps<ListRowPart> & { children: string }) {
  return <Text {...useTextPart(props, "title")}>{children}</Text>;
});

export const Description = memo(function Description({
  children,
  ...props
}: PartProps<ListRowPart> & { children: string }) {
  return <Text {...useTextPart(props, "description")}>{children}</Text>;
});

/** The trailing value, e.g. the selected network. Pass the same text as the row's `detail` so it is spoken. */
export const Detail = memo(function Detail({ children, ...props }: PartProps<ListRowPart> & { children: string }) {
  return <Text {...useTextPart(props, "detail")} numberOfLines={1}>{children}</Text>;
});

/**
 * Trailing content. A control here (a switch, a button) stays its own touch target and accessible
 * element. Text and `Icon` glyphs stay inside the row instead, so a tap on them presses the row.
 * Set `decorative` to keep any other passive content (a badge, an avatar) inside the row, or
 * `decorative={false}` to make it an independent target.
 */
export const Trailing = memo(function Trailing({
  children,
  decorative: _decorative,
  ...props
}: PartProps<ListRowPart> & { children: ReactNode; decorative?: boolean }) {
  const { layout, style, text } = useListRowPart(props, "trailing");
  return (
    <View layout={layout} style={style}>
      {typeof children === "string" ? <Text {...text}>{children}</Text> : children}
    </View>
  );
});

function Accessory({ symbol, ...props }: PartProps<ListRowPart> & { symbol: string }) {
  const { layout, style, text } = useListRowPart(props, "accessory");
  return (
    <View layout={layout} style={style}>
      <Glyph symbol={symbol} size={text?.fontSize} color={text?.color} />
    </View>
  );
}

/** The disclosure chevron of a row that opens another screen. */
export const Chevron = memo(function Chevron(props: PartProps<ListRowPart>) {
  return <Accessory {...props} symbol="chevron.right" />;
});

/** The checkmark of a selected choice row. The row's selected trait carries the state. */
export const Checkmark = memo(function Checkmark(props: PartProps<ListRowPart>) {
  const { tokens } = useTheme();
  const { layout, style } = useListRowPart(props, "accessory");
  return (
    <View layout={layout} style={style}>
      <Glyph symbol="checkmark" size={17} color={tokens.colors.accent} />
    </View>
  );
});

/**
 * An inset hairline. Sections draw one above every row after the first, so use this only to
 * separate rows you lay out yourself.
 */
export const Divider = memo(function Divider({ inset, ...props }: PartProps<ListRowPart> & { inset?: number }) {
  const { instance, part } = rowParts.usePart(props, "divider");
  const { layout, style } = instance.style(part);
  const styles = useMemo<SeparatorStyles>(() => ({ root: () => ({ style }) }), [style]);
  return <Separator layout={layout} styles={styles} inset={{ start: inset ?? dividerInset(instance.size, false) }} />;
});

/** Draws the row's top separator when a section placed it after another row. */
export function RowDivider({ hasLeading }: { hasLeading: boolean }) {
  const position = useContext(RowPositionContext);
  const section = useContext(SectionContext);
  const { instance } = rowParts.usePart({}, "divider");
  if (!section?.dividers || position === undefined || position === 0) return null;
  return <Divider inset={dividerInset(instance.size, hasLeading)} />;
}

function useSectionPart(props: PartProps<ListSectionPart>, defaultPart: ListSectionPart) {
  const section = useContext(SectionContext);
  if (section === undefined) throw new Error("ListSection parts must be inside ListSection.Root.");
  const { text, ...view } = section.style(props.part ?? defaultPart);
  return { view, text };
}

/** The section title above the rows. VoiceOver can jump to it with the headings rotor. */
export const SectionHeader = memo(function SectionHeader({
  children,
  ...props
}: PartProps<ListSectionPart> & { children: string }) {
  const { view, text } = useSectionPart(props, "header");
  return (
    <Semantics role="text" heading label={children} {...view}>
      <Text {...text}>{children}</Text>
    </Semantics>
  );
});

/** Explanatory text below the rows. */
export const SectionFooter = memo(function SectionFooter({
  children,
  ...props
}: PartProps<ListSectionPart> & { children: string }) {
  const { view, text } = useSectionPart(props, "footer");
  return (
    <Text {...view} {...text}>
      {children}
    </Text>
  );
});
