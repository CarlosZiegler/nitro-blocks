import { createContext } from "react";
import { createParts, type PartStyleResolver } from "../../parts";
import type { ListRowSize, ListRowVariant } from "./primitive";
import type { ListRowPart, ListRowStyles, ListSectionPart } from "./styles";

export type SectionInstance = {
  style: PartStyleResolver<ListSectionPart>;
  size: ListRowSize;
  inset: boolean;
  dividers: boolean;
  rowStyles?: ListRowStyles;
};

export type RowInstance = {
  style: PartStyleResolver<ListRowPart>;
  size: ListRowSize;
  variant: ListRowVariant;
};

export const SectionContext = createContext<SectionInstance | undefined>(undefined);
/** A row's index within its section, so every row after the first draws a separator. */
export const RowPositionContext = createContext<number | undefined>(undefined);
export const rowParts = createParts<ListRowPart, RowInstance>("ListRow");
