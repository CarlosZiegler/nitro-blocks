import { Children, isValidElement, type ReactNode } from "react";
import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";
import { createValueStore } from "../../core/value-store";

/** The section fill: the inset-grouped surface steps, or none for a plain list. */
export type ListSectionVariant = "default" | "secondary" | "tertiary" | "transparent";
/** What a row does: navigate or act (`default`), pick one option (`choice`), or destroy (`danger`). */
export type ListRowVariant = "default" | "choice" | "danger";
export type ListRowSize = "sm" | "md" | "lg";
/** Trailing glyph drawn after the detail text. */
export type ListRowAccessory = "none" | "chevron" | "checkmark";
/** The fill of a leading icon tile. */
export type ListRowIconTint = "accent" | "success" | "warning" | "danger" | "default";

export type ListSectionState = { inset: boolean };
export type ListRowState = {
  disabled: boolean;
  selected: boolean;
  /** The row runs an action or picks an option, so it is one button for VoiceOver. */
  interactive: boolean;
  /** The row sits in an inset-grouped section with a fill. */
  inset: boolean;
};
export type ListRowActions = {
  press(source?: ActionSource): ActionStatus;
  select(source?: ActionSource): ChangeStatus;
};

export const listRowPrimitive = definePrimitive<ListRowState, ListRowActions>()({
  parts: [
    "row",
    "leading",
    "icon",
    "content",
    "title",
    "description",
    "detail",
    "trailing",
    "accessory",
    "divider",
  ],
});

export const listSectionPrimitive = definePrimitive<ListSectionState, Record<string, never>>()({
  parts: ["section", "header", "footer"],
});

export function pressListRow(
  state: Pick<ListRowState, "disabled">,
  source: ActionSource,
  onPress?: (details: ActionDetails) => void,
) {
  return activate(state.disabled, source, onPress);
}

export function selectListRow(
  state: Pick<ListRowState, "disabled">,
  source: ActionSource,
  onSelect?: (details: ActionDetails) => void,
) {
  return activate(state.disabled, source, onSelect);
}

type ChoiceSelection = {
  selected?: boolean;
  defaultSelected?: boolean;
  disabled: boolean;
  onSelect?(details: ActionDetails): void;
};

/** An observer receives the request before the value commits or waits for a controlled owner. */
export function createListRowSelection(read: () => ChoiceSelection, defaultSelected = read().defaultSelected) {
  return createValueStore(() => {
    const { selected, disabled, onSelect } = read();
    return {
      value: selected,
      defaultValue: defaultSelected,
      disabled,
      onValueChange: (_, details) => onSelect?.(details),
    };
  }, false);
}

export function listRowAgentCanPress(variant: ListRowVariant, pressable: boolean, hasConfirmation: boolean) {
  return pressable && variant !== "choice" && (variant !== "danger" || hasConfirmation);
}

/** The role a row announces, from what it can do. */
export function listRowRole(variant: ListRowVariant, pressable: boolean): "radio" | "button" | "text" {
  if (variant === "choice") return "radio";
  return pressable ? "button" : "text";
}

/** A choice row shows a checkmark while selected unless another accessory is set. */
/**
 * Where `Trailing` content goes. `inside` keeps it in the row's button, so a tap on it presses the
 * row and assistive technology hears one element. `outside` gives it its own touch target and
 * accessibility element, for an independent action such as a switch or a button.
 *
 * `decorative` decides when set. Otherwise text and glyphs (`isGlyph`) stay inside and anything
 * else is treated as an independent action.
 */
export function trailingPlacement(
  decorative: boolean | undefined,
  children: ReactNode,
  isGlyph: (child: ReactNode) => boolean,
): "inside" | "outside" {
  if (decorative !== undefined) return decorative ? "inside" : "outside";
  const items = Children.toArray(children);
  const passive = items.every(
    (child) => typeof child === "string" || typeof child === "number" || (isValidElement(child) && isGlyph(child)),
  );
  return passive ? "inside" : "outside";
}

export function resolveAccessory(
  accessory: ListRowAccessory | undefined,
  variant: ListRowVariant,
  selected: boolean,
): ListRowAccessory {
  if (accessory !== undefined) return accessory;
  return variant === "choice" && selected ? "checkmark" : "none";
}

/** VoiceOver reads the title and the description as one name, like a UIKit cell. */
export function spokenRowLabel(label: string, description: string | undefined) {
  return description ? `${label}, ${description}` : label;
}
