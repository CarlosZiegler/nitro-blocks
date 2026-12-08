import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";

/** `single` keeps at most one item open; `multiple` lets any number stay open. */
export type AccordionSelectionMode = "single" | "multiple";
/** `default` is a plain list with hairlines, `surface` one card, `splitted` one card per item. */
export type AccordionVariant = "default" | "surface" | "splitted";
export type AccordionSize = "sm" | "md" | "lg";
/** The keys of the expanded items. */
export type AccordionValue = readonly string[];
export type AccordionState = {
  expanded: boolean;
  disabled: boolean;
  /** The item is the first one, so it draws no divider above it. */
  first: boolean;
};
export type AccordionActions = {
  expand(key: string, source?: ActionSource): ChangeStatus;
  collapse(key: string, source?: ActionSource): ChangeStatus;
  toggle(key: string, source?: ActionSource): ChangeStatus;
};

export const accordionPrimitive = definePrimitive<AccordionState, AccordionActions>()({
  parts: ["root", "item", "trigger", "heading", "title", "description", "indicator", "content"],
});

export const emptyAccordionValue: AccordionValue = [];

export function isAccordionKey(input: unknown): input is string {
  return typeof input === "string" && input.length > 0;
}

/** A value that fits the mode: `single` keeps only its first key. */
export function normalizeAccordionValue(mode: AccordionSelectionMode, value: AccordionValue): AccordionValue {
  return mode === "single" && value.length > 1 ? value.slice(0, 1) : value;
}

export function expandAccordionKey(mode: AccordionSelectionMode, value: AccordionValue, key: string) {
  if (mode === "single") return value.length === 1 && value[0] === key ? value : [key];
  return value.includes(key) ? value : [...value, key];
}

export function collapseAccordionKey(value: AccordionValue, key: string) {
  return value.includes(key) ? value.filter((item) => item !== key) : value;
}

export function toggleAccordionKey(mode: AccordionSelectionMode, value: AccordionValue, key: string) {
  return value.includes(key) ? collapseAccordionKey(value, key) : expandAccordionKey(mode, value, key);
}

/** Same keys, in any order. */
export function sameAccordionValue(a: AccordionValue, b: AccordionValue) {
  return a.length === b.length && a.every((key) => b.includes(key));
}
