import { useMemo, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { usePartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { sectionChildren } from "../section-children";
import { RowPositionContext, SectionContext } from "./context";
import { SectionFooter, SectionHeader } from "./parts";
import type { ListRowSize, ListSectionVariant } from "./primitive";
import { listSectionStyles, type ListRowStyles, type ListSectionStyles } from "./styles";

export type ListSectionProps = Pick<SharedViewProps, "layout"> & {
  /** Short title above the rows. */
  header?: string;
  /** Explanation below the rows. */
  footer?: string;
  /** The inset-grouped fill. `transparent` draws a plain list. Defaults to `default`. */
  variant?: ListSectionVariant;
  /** Row size for every row that does not set its own. Defaults to `md`. */
  size?: ListRowSize;
  /** Separators between rows, inset to the row text. Defaults to true. */
  dividers?: boolean;
  styles?: ListSectionStyles;
  /** Styles for every row that does not pass its own `styles`. */
  rowStyles?: ListRowStyles;
  children?: ReactNode;
};

const column = { gap: 0 } as const;

/** A group of rows: header, rounded surface with inset separators, footer. */
export function SectionRoot({
  header,
  footer,
  variant = "default",
  size = "md",
  dividers = true,
  styles,
  rowStyles,
  layout,
  children,
}: ListSectionProps) {
  const { tokens } = useTheme();
  const inset = variant !== "transparent";
  const { style } = usePartStyles(tokens, variant, size, { inset }, listSectionStyles, styles, "listSection");
  const instance = useMemo(
    () => ({ style, size, inset, dividers, rowStyles }),
    [style, size, inset, dividers, rowStyles],
  );
  const section = style("section");
  const rows = sectionChildren(children).map(({ child, key }, index) => (
    <RowPositionContext.Provider key={key} value={index}>
      {child}
    </RowPositionContext.Provider>
  ));
  return (
    <SectionContext.Provider value={instance}>
      <View layout={layout ?? column}>
        {header === undefined ? null : <SectionHeader>{header}</SectionHeader>}
        <View layout={section.layout} style={section.style}>
          {rows}
        </View>
        {footer === undefined ? null : <SectionFooter>{footer}</SectionFooter>}
      </View>
    </SectionContext.Provider>
  );
}
