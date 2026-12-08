import { createContext, useContext } from "react";
import type { ActionSource, ActionStatus, ChangeStatus } from "../../core";
import { createParts, type PartProps, type PartStyleResolver } from "../../parts";
import type { ResolvedThemeTokens } from "../../theme";
import type { TabView } from "./indicator";
import type { TabItem, TabsSize, TabsVariant } from "./primitive";
import type { TabsPart, TabsStyles } from "./styles";

export type TabsInstance = {
  tokens: ResolvedThemeTokens;
  style: PartStyleResolver<TabsPart>;
  styles?: TabsStyles;
  variant: TabsVariant;
  size: TabsSize;
  scrollable: boolean;
  items: readonly TabItem[];
  value: string;
  disabled: boolean;
  select(key: string, source: ActionSource): ChangeStatus;
  /** Agent selection: waits for a controlled owner's render and reports the outcome. */
  settleSelect(key: string, source: "agent"): Promise<ActionStatus>;
  /** Native tab views by key, read by the indicator after layout. */
  tabs: Map<string, TabView>;
  tabViewListeners: Set<() => void>;
};

export const parts = createParts<TabsPart, TabsInstance>("Tabs");
export const TabContext = createContext<PartStyleResolver<TabsPart> | undefined>(undefined);

/** Resolve a part's style inside `Tabs.Root`, for custom children that opt in with `part`. */
export function useTabsPart(props: PartProps<TabsPart>, defaultPart: TabsPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  const tab = useContext(TabContext);
  return (part === "tab" || part === "label") && tab ? tab(part) : instance.style(part);
}
