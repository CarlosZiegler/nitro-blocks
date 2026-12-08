import { createContext, createElement, useContext, type ReactElement } from "react";
import type { AccessibilityAction } from "./NativeSemanticsView.nitro";

/**
 * Extra semantics a wrapper gives the first activatable control inside it, e.g. a tooltip's text
 * as the control's hint and an action to show the tooltip. Nested controls do not inherit it.
 */
export type SemanticsAugment = {
  hint?: string;
  actions?: readonly AccessibilityAction[];
};

const AugmentContext = createContext<SemanticsAugment | undefined>(undefined);

export function SemanticsAugmentProvider({ value, children }: { value: SemanticsAugment | undefined; children: ReactElement | ReactElement[] | undefined }) {
  return createElement(AugmentContext.Provider, { value }, children);
}

export function joinHints(own: string | undefined, extra: string | undefined): string | undefined {
  if (!extra) return own;
  if (!own) return extra;
  return `${own}. ${extra}`;
}

/**
 * Read the augment for an activatable control. `wrap` closes the augment over the control's own
 * subtree so a nested control does not receive it again.
 */
export function useSemanticsAugment(activatable: boolean) {
  const augment = useContext(AugmentContext);
  if (!augment || !activatable) return undefined;
  return {
    augment,
    wrap: (element: ReactElement) => createElement(AugmentContext.Provider, { value: undefined }, element),
  };
}
