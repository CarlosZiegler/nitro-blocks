import type { Confirmation } from "../../agent";
import {
  actionDetails,
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";
import { createSnapshotStore } from "../../core/value-store";
import type { NativePartStyle } from "../../parts";
import type { ChipStyles } from "../chip/chip-styles";
import {
  normalizeRemoveConfirmation,
  type ChipColor,
  type ChipSize,
  type ChipVariant,
} from "../chip/primitive";

export type TagGroupSelectionMode = "none" | "single" | "multiple";
export type TagGroupVariant = ChipVariant;
export type TagGroupColor = ChipColor;
export type TagGroupSize = ChipSize;

export type TagGroupItem = {
  value: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  removeLabel?: string;
};

export type TagGroupRemoveConfirm =
  | Confirmation
  | ((item: TagGroupItem) => Confirmation | undefined);

export function resolveTagRemoveConfirmation(
  removeConfirm: TagGroupRemoveConfirm | undefined,
  item: TagGroupItem | undefined,
): Confirmation | undefined {
  if (removeConfirm === undefined || item === undefined) return undefined;
  const raw = typeof removeConfirm === "function" ? removeConfirm(item) : removeConfirm;
  return normalizeRemoveConfirmation(raw);
}

export function mergeTagChipStyles(
  tagSlot: NativePartStyle,
  styles?: ChipStyles,
): ChipStyles | undefined {
  const hasStyle = tagSlot.style !== undefined && Object.keys(tagSlot.style).length > 0;
  const hasText = tagSlot.text !== undefined && Object.keys(tagSlot.text).length > 0;
  if (!hasStyle && !hasText) return styles;
  return {
    ...styles,
    ...(hasStyle
      ? {
          root: (ctx) => {
            const override = styles?.root?.(ctx);
            return {
              layout: override?.layout,
              style: { ...tagSlot.style, ...override?.style },
              text: override?.text,
            };
          },
        }
      : undefined),
    ...(hasText
      ? {
          label: (ctx) => {
            const override = styles?.label?.(ctx);
            return {
              layout: override?.layout,
              style: override?.style,
              text: { ...tagSlot.text, ...override?.text },
            };
          },
        }
      : undefined),
  };
}

export function sameTagItems(a: readonly TagGroupItem[], b: readonly TagGroupItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i]!;
    const right = b[i]!;
    if (
      left.value !== right.value ||
      left.label !== right.label ||
      left.icon !== right.icon ||
      left.disabled !== right.disabled ||
      left.removeLabel !== right.removeLabel
    ) {
      return false;
    }
  }
  return true;
}

export type TagGroupState = {
  disabled: boolean;
  selectionMode: TagGroupSelectionMode;
  value: readonly string[];
  color: TagGroupColor;
};

export type TagGroupActions = {
  select(key: string, source?: ActionSource): ChangeStatus;
  toggle(key: string, source?: ActionSource): ChangeStatus;
  remove(key: string, source?: ActionSource): ActionStatus;
};

export type TagGroupOptions = {
  selectionMode?: TagGroupSelectionMode;
  value?: readonly string[];
  defaultValue?: readonly string[];
  disabled?: boolean;
  disabledKeys?: readonly string[];
  items: readonly TagGroupItem[];
  onValueChange?: (keys: readonly string[], details: ActionDetails) => void;
  onRemove?: (key: string, details: ActionDetails) => void;
};

export const tagGroupPrimitive = definePrimitive<TagGroupState, TagGroupActions>()({
  parts: ["root", "label", "hint", "list", "tag"],
});

export function normalizeTagKeys(
  keys: readonly string[] | undefined,
  mode: TagGroupSelectionMode,
  items: readonly TagGroupItem[],
): string[] {
  if (mode === "none" || !keys || keys.length === 0) return [];
  const valid = items.length > 0 ? new Set(items.map((item) => item.value)) : undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    if (valid && !valid.has(key)) continue;
    seen.add(key);
    result.push(key);
    if (mode === "single") break;
  }
  return result;
}

export function sameTagKeys(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((key, index) => key === b[index]);
}

export function createTagGroupModel(options: () => TagGroupOptions, changed = () => {}) {
  const { get, select, toggle, remove, actions } = createTagGroupStore(options, changed);
  return { get, select, toggle, remove, actions };
}

export function createTagGroupStore(options: () => TagGroupOptions, changed = () => {}) {
  const initial = options();
  const snapshot = createSnapshotStore(normalizeTagKeys(
    initial.defaultValue,
    initial.selectionMode ?? "none",
    initial.items,
  ));

  const get = (): string[] => {
    const current = options();
    const mode = current.selectionMode ?? "none";
    const source = current.value ?? snapshot.getSnapshot();
    return normalizeTagKeys(source, mode, current.items);
  };

  function isKeyDisabled(current: TagGroupOptions, key: string, item?: TagGroupItem): boolean {
    return Boolean(
      current.disabled || item?.disabled || current.disabledKeys?.includes(key),
    );
  }

  function commitSelection(next: string[], source: ActionSource): ChangeStatus {
    const current = options();
    if (sameTagKeys(get(), next)) return "accepted";
    const details = actionDetails(source);
    current.onValueChange?.(next, details);
    if (details.defaultPrevented) return "refused";
    if (current.value !== undefined) {
      return sameTagKeys(get(), next) ? "accepted" : "requested";
    }
    snapshot.set(next);
    changed();
    return "accepted";
  }

  function select(key: string, source: ActionSource = "api") {
    const current = options();
    const mode = current.selectionMode ?? "none";
    if (mode === "none") return { status: "unavailable" as const, next: get() };
    const item = current.items.find((entry) => entry.value === key);
    if (!item) return { status: "unavailable" as const, next: get() };
    if (isKeyDisabled(current, key, item)) return { status: "disabled" as const, next: get() };

    const selected = get();
    const next =
      mode === "single"
        ? [key]
        : selected.includes(key)
          ? selected
          : [...selected, key];
    return { status: commitSelection(next, source), next };
  }

  function toggle(key: string, source: ActionSource = "api") {
    const current = options();
    const mode = current.selectionMode ?? "none";
    if (mode === "none") return { status: "unavailable" as const, next: get() };
    const item = current.items.find((entry) => entry.value === key);
    if (!item) return { status: "unavailable" as const, next: get() };
    if (isKeyDisabled(current, key, item)) return { status: "disabled" as const, next: get() };

    const selected = get();
    const exists = selected.includes(key);
    let next: string[];
    if (mode === "single") {
      next = exists ? [] : [key];
    } else {
      next = exists ? selected.filter((entry) => entry !== key) : [...selected, key];
    }
    return { status: commitSelection(next, source), next };
  }

  function remove(key: string, source: ActionSource = "api"): ActionStatus {
    const current = options();
    const item = current.items.find((entry) => entry.value === key);
    if (!item) return "unavailable";
    if (isKeyDisabled(current, key, item)) return "disabled";
    if (!current.onRemove) return "unavailable";
    const status = activate(false, source, (details) => current.onRemove?.(key, details));
    if (status === "accepted" && current.value === undefined) {
      const selected = snapshot.getSnapshot();
      // Removing an unselected tag leaves the selection, and its identity, unchanged.
      if (selected.includes(key)) snapshot.set(selected.filter((entry) => entry !== key));
      changed();
    }
    return status;
  }

  return {
    snapshot,
    get,
    select,
    toggle,
    remove,
    actions: {
      select: (key, source) => select(key, source).status,
      toggle: (key, source) => toggle(key, source).status,
      remove,
    } satisfies TagGroupActions,
  };
}
