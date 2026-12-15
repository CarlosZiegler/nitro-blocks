import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";
import type { Money } from "../amount-field/money";

export interface ActivityItem {
  /** Stable transaction identifier, unique across all sections. */
  id: string;
  title: string;
  /** Localized text such as Pending or Cancelled. */
  statusLabel?: string;
  status?: "completed" | "pending" | "cancelled" | "failed";
  /** A short brand mark, initials or symbol. */
  logo?: string;
  /** Optional HTTPS logo image. The mark is used until it loads. */
  logoUrl?: string;
  amount: Money;
  secondaryAmount?: Money;
}
export interface ActivitySection {
  id: string;
  /** Localized date or date range. */
  label: string;
  items: readonly ActivityItem[];
}
export type ActivityListState = { empty: boolean; disabled: boolean; loading: boolean };
export type ActivityListActions = {
  scrollTo(id: string): ActionStatus;
  select(id: string, source?: ActionSource): ActionStatus;
};
export const activityListPrimitive = definePrimitive<ActivityListState, ActivityListActions>()({
  parts: ["root", "list", "placeholder"],
});
