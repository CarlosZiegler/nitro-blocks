import {
  Checkmark,
  Chevron,
  Content,
  Description,
  Detail,
  Divider,
  Icon,
  Leading,
  SectionFooter,
  SectionHeader,
  Title,
  Trailing,
} from "./parts";
import { RowRoot } from "./row";
import { SectionRoot } from "./section";

/** The ListGroup family: `Root` is a section of rows and `Item` one row. */
export const ListGroup = {
  Root: SectionRoot,
  Header: SectionHeader,
  Footer: SectionFooter,
  Item: RowRoot,
  Leading,
  Icon,
  Content,
  Title,
  Description,
  Detail,
  Trailing,
  Chevron,
  Checkmark,
  Divider,
};

/** The same section under its original name. */
export const ListSection = { Root: SectionRoot, Header: SectionHeader, Footer: SectionFooter };
/** The same row and parts under their original names. */
export const ListRow = {
  Root: RowRoot,
  Leading,
  Icon,
  Content,
  Title,
  Description,
  Detail,
  Trailing,
  Chevron,
  Checkmark,
  Divider,
};

export { useListRowPart } from "./parts";
export type { ListRowProps } from "./row";
export type { ListSectionProps } from "./section";
export { dividerInset, listRowMetrics, listRowStyles, listSectionStyles } from "./styles";
export type { ListRowPart, ListRowStyles, ListSectionPart, ListSectionStyles } from "./styles";
export {
  listRowPrimitive,
  listRowRole,
  listSectionPrimitive,
  pressListRow,
  resolveAccessory,
  selectListRow,
  spokenRowLabel,
} from "./primitive";
export type {
  ListRowAccessory,
  ListRowActions,
  ListRowIconTint,
  ListRowSize,
  ListRowState,
  ListRowVariant,
  ListSectionState,
  ListSectionVariant,
} from "./primitive";
