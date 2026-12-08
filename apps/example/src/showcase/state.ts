import { createContext, useContext } from "react";
import type { StackNavigationProp } from "nitro-ui-navigation";
import type { Currency, Transaction } from "./ledger";

export type Tab = "home" | "insights" | "payments" | "cards" | "profile";
export type Panel =
  | "more"
  | "accounts"
  | "filters"
  | "cardDetails"
  | "limits"
  | "accountDetails"
  | "widgets"
  | "review"
  | "transaction";
export type BankRoutes = {
  Dashboard: undefined;
  History: { query?: string } | undefined;
  Amount: { mode: "add" | "move" };
  Panel: undefined;
};
export type Navigation = StackNavigationProp<BankRoutes>;
export interface BankState {
  tab: Tab;
  setTab(value: Tab): void;
  currency: Currency;
  setCurrency(value: Currency): void;
  filters: Currency[];
  setFilters(value: Currency[]): void;
  card: number;
  setCard(value: number): void;
  frozen: boolean[];
  setFrozen(value: boolean[]): void;
  widgets: { monthly: boolean; watchlist: boolean };
  setWidgets(value: { monthly: boolean; watchlist: boolean }): void;
  panel: Panel | null;
  show(panel: Panel, navigation: Navigation): void;
  close(): void;
  transaction: Transaction;
  setTransaction(value: Transaction): void;
  review: string;
  setReview(value: string): void;
  exit(): void;
}
export const BankContext = createContext<BankState | null>(null);
export function useBank() {
  const state = useContext(BankContext);
  if (!state) throw new Error("Fernway screen requires a bank context");
  return state;
}
