import {
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";
import { createValueStore } from "../../core/value-store";
import type { ReorderableListActions, ReorderableListState } from "../reorderable-list/primitive";

/** What turned edit mode on or off: a long press that lifted an item, or a controller or agent command. */
export type EditModeReason = "longPress" | "command";
export interface EditModeDetails extends ActionDetails {
  readonly reason: EditModeReason;
}

export type EditModeOptions = {
  /** Controlled edit mode. */
  editing?: boolean;
  defaultEditing?: boolean;
  disabled?: boolean;
  /** Before edit mode changes; `details.preventDefault()` keeps it as it is. */
  onEditingChange?(editing: boolean, details: EditModeDetails): void;
};

export type ReorderableGridActions = ReorderableListActions & {
  enterEditMode(source?: ActionSource): ChangeStatus;
  exitEditMode(source?: ActionSource): ChangeStatus;
  /** Scrolls until the row holding `key` sits at the top of the grid. */
  scrollToKey(key: string, source?: ActionSource): ActionStatus;
};

export type ReorderableGridState = ReorderableListState;

export const reorderableGridPrimitive = definePrimitive<ReorderableGridState, ReorderableGridActions>()({
  parts: ["root", "item", "handle", "dropIndicator", "preview"],
});

/**
 * Edit mode of a reorderable grid, the one place it changes: a lift, `api` and the agent all go
 * through `set`, so the owner hears each change once with its source and reason.
 */
export function createEditMode(read: () => EditModeOptions) {
  let reason: EditModeReason = "command";
  const store = createValueStore<boolean>(() => {
    const options = read();
    return {
      value: options.editing,
      defaultValue: options.defaultEditing,
      disabled: options.disabled,
      onValueChange: (editing, details) =>
        options.onEditingChange?.(editing, Object.assign(details, { reason }) as EditModeDetails),
    };
  }, false);
  return {
    snapshot: store.snapshot,
    get: store.get,
    set(editing: boolean, source: ActionSource, why: EditModeReason): ChangeStatus {
      reason = why;
      return store.change(editing, source);
    },
  };
}

export type EditModeModel = ReturnType<typeof createEditMode>;
