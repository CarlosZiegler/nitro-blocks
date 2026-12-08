import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import type { Money } from "../amount-field/money";

export interface SummaryRow {
  id: string;
  label: string;
  value: string | Money;
  kind?: "detail" | "discount" | "total";
  /** Explicitly opt a row into OS clipboard copying. */
  copyable?: boolean;
  info?: { title: string; message: string; label: string; closeLabel: string };
}
export interface SummaryGroup {
  id: string;
  label: string;
  rows: readonly SummaryRow[];
}
export type SummaryListItem = SummaryRow | SummaryGroup;
export type SummaryListState = { expanded: readonly string[]; disabled: boolean };
export type SummaryListActions = { toggle(id: string, source?: ActionSource): ChangeStatus };
export const summaryListPrimitive = definePrimitive<SummaryListState, SummaryListActions>()({
  parts: ["root", "group", "row", "label", "value", "total", "discount", "info"],
});

export function toggleSummaryGroup(value: readonly string[], id: string): readonly string[] {
  return value.includes(id) ? value.filter((key) => key !== id) : [...value, id];
}
