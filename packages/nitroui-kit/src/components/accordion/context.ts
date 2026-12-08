import { createContext } from "react";
import type { ActionSource, ChangeStatus } from "../../core";
import { createParts, type PartStyleResolver } from "../../parts";
import type { ResolvedThemeTokens } from "../../theme";
import type { AccordionSize, AccordionValue, AccordionVariant } from "./primitive";
import type { AccordionPart, AccordionStyles } from "./styles";
import type { AccordionAgentActions, AccordionEntry } from "./use-accordion";

export type AccordionInstance = {
  tokens: ResolvedThemeTokens;
  style: PartStyleResolver<AccordionPart>;
  styles?: AccordionStyles;
  variant: AccordionVariant;
  size: AccordionSize;
  expanded: AccordionValue;
  disabled: boolean;
  expandedLabel: string;
  collapsedLabel: string;
  toggle(key: string, source: ActionSource): ChangeStatus;
  expand(key: string, source: ActionSource): ChangeStatus;
  collapse(key: string, source: ActionSource): ChangeStatus;
  agent: AccordionAgentActions;
  entries: Map<string, AccordionEntry>;
};

/** One item's key, state and style resolver, shared by its trigger and content. */
export type AccordionItemInstance = {
  key: string;
  expanded: boolean;
  disabled: boolean;
  style: PartStyleResolver<AccordionPart>;
};

export const accordionParts = createParts<AccordionPart, AccordionInstance>("Accordion");
export const ItemContext = createContext<AccordionItemInstance | undefined>(undefined);
/** The item's position among its siblings; items after the first draw a divider. */
export const ItemIndexContext = createContext(0);
