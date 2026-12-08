import type { Confirmation } from "../../agent";
import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";
import { createValueStore } from "../../core/value-store";

export type ChipVariant = "primary" | "secondary" | "tertiary" | "soft";
export type ChipColor = "default" | "accent" | "success" | "warning" | "danger";
export type ChipSize = "sm" | "md" | "lg";
export type RemoveConfirmation = Confirmation | (() => Confirmation);

export type ChipState = {
  disabled: boolean;
  selected: boolean;
  color: ChipColor;
  selectable: boolean;
  removable: boolean;
  /** Whether the root renders a remove slot beside the main content. */
  hasRemoveSlot?: boolean;
};

export type ChipActions = {
  toggle(source?: ActionSource): ChangeStatus;
  remove(source?: ActionSource): ActionStatus;
};

export type ChipModelOptions = {
  disabled?: boolean;
  selectable?: boolean;
  selected?: boolean;
  defaultSelected?: boolean;
  removable?: boolean;
  removeLabel?: string;
  onToggle?: (selected: boolean, details: ActionDetails) => void;
  onRemove?: (details: ActionDetails) => void;
};

export const chipPrimitive = definePrimitive<ChipState, ChipActions>()({
  parts: ["root", "leading", "label", "remove"],
});

export function normalizeRemoveConfirmation(
  input: RemoveConfirmation | undefined,
): Confirmation | undefined {
  const confirmation = typeof input === "function" ? input() : input;
  if (
    typeof confirmation?.message !== "string" || !confirmation.message.trim() ||
    typeof confirmation.approveLabel !== "string" || !confirmation.approveLabel.trim() ||
    typeof confirmation.cancelLabel !== "string" || !confirmation.cancelLabel.trim()
  ) {
    return undefined;
  }
  return confirmation;
}

export function toggleChip(
  state: Pick<ChipState, "disabled" | "selected">,
  source: ActionSource,
  onToggle?: (details: ActionDetails) => void,
) {
  return activate(state.disabled, source, onToggle);
}

export function removeChip(
  state: Pick<ChipState, "disabled" | "selected">,
  source: ActionSource,
  onRemove?: (details: ActionDetails) => void,
) {
  return activate(state.disabled, source, onRemove);
}

export function createChipModel(options: () => ChipModelOptions, changed = () => {}) {
  const value = createValueStore(() => {
    const current = options();
    return {
      value: current.selected,
      defaultValue: current.defaultSelected,
      disabled: current.disabled,
      onValueChange: current.onToggle,
    };
  }, false);

  const isSelectable = () => {
    const current = options();
    return (
      current.selectable ??
      (current.onToggle !== undefined ||
        current.defaultSelected !== undefined ||
        current.selected !== undefined)
    );
  };

  const isRemovable = () => {
    const current = options();
    return (
      current.removable ??
      (current.onRemove !== undefined || current.removeLabel !== undefined)
    );
  };

  const getSelected = () => (isSelectable() ? value.get() : Boolean(options().selected));

  function toggle(source: ActionSource = "api") {
    const current = options();
    if (!isSelectable()) return { status: "unavailable" as const, next: getSelected() };
    if (current.disabled) return { status: "disabled" as const, next: getSelected() };
    if (current.selected !== undefined && !current.onToggle) {
      return { status: "unavailable" as const, next: current.selected };
    }
    const next = !value.get();
    const status = value.change(next, source);
    if (status === "accepted" && current.selected === undefined) changed();
    return { status, next };
  }

  function remove(source: ActionSource = "api"): ActionStatus {
    const current = options();
    if (!isRemovable()) return "unavailable";
    return removeChip(
      { disabled: Boolean(current.disabled), selected: false },
      source,
      current.onRemove,
    );
  }

  return {
    snapshot: value.snapshot,
    getSelected,
    toggle,
    remove,
    actions: {
      toggle: (source) => toggle(source).status,
      remove,
    } satisfies ChipActions,
  };
}
