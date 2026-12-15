import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ChangeStatus,
} from "../../core";
import { createSnapshotStore } from "../../core/value-store";
import { choiceCardCopy, type ChoiceCardLabels, type ChoiceLocale } from "./labels";

export type { ChoiceCardLabels, ChoiceLocale } from "./labels";

export type ChoiceCardVariant = "list" | "grid";
export type ChoiceCardSelection = "single" | "multiple";
export type ChoiceCardSize = "sm" | "md" | "lg";

export type ChoiceCardItem = {
  value: string;
  /** Spoken name. When omitted, the card builds one from the title, price, badge and description. */
  label?: string;
  title: string;
  description?: string;
  price?: string;
  /** Shown struck through beside `price`. Included in the spoken name as a was/now phrase. */
  compareAt?: string;
  badge?: string;
  /** SF Symbol, drawn with the kit glyph on Android. */
  icon?: string;
  disabled?: boolean;
  /** Extra copy revealed while this card is selected. `Content` shows it when that part has no children. */
  detail?: string;
};

export function choiceCardLabels(locale: ChoiceLocale = "en"): ChoiceCardLabels {
  return choiceCardCopy[locale];
}

/** The name VoiceOver reads for one card. A `label` replaces the generated phrase. */
export function choiceSpokenLabel(item: ChoiceCardItem, labels: ChoiceCardLabels): string {
  if (item.label) return item.label;
  const parts = [item.title];
  if (item.compareAt && item.price) parts.push(labels.compared(item.compareAt, item.price));
  else if (item.price) parts.push(item.price);
  if (item.badge) parts.push(item.badge);
  if (item.description) parts.push(item.description);
  return parts.join(", ");
}

export type ChoiceItemAnatomy = {
  /** Part children replace the built-in indicator, title, description, price, badge and icon. */
  custom: boolean;
  /** `part` is the caller's `Content`, which falls back to `detail` when it has no children. */
  expanded: "loose" | "detail" | "part" | "none";
};

/** The README anatomy lists parts as children. Loose children stay the expanded detail. */
export function choiceItemAnatomy(input: {
  parts: readonly string[];
  looseCount: number;
  detail?: string;
}): ChoiceItemAnatomy {
  if (input.parts.length === 0) {
    if (input.looseCount > 0) return { custom: false, expanded: "loose" };
    if (input.detail) return { custom: false, expanded: "detail" };
    return { custom: false, expanded: "none" };
  }
  if (input.parts.includes("content")) return { custom: true, expanded: "part" };
  if (input.detail) return { custom: true, expanded: "detail" };
  return { custom: true, expanded: "none" };
}

/** `Content` shows its children, otherwise the item detail. */
export function choiceContentSource(hasChildren: boolean, detail?: string): "children" | "detail" | "empty" {
  if (hasChildren) return "children";
  if (detail) return "detail";
  return "empty";
}

/** "2 of 3, selected". `index` is 1-based. */
export function choicePosition(
  index: number,
  count: number,
  selected: boolean,
  labels: ChoiceCardLabels,
): string {
  return labels.position(index, count, selected);
}

export type ChoiceCardState = {
  disabled: boolean;
  selection: ChoiceCardSelection;
  value: readonly string[];
};

export type ChoiceCardActions = {
  select(key: string, source?: ActionSource): ChangeStatus;
  toggle(key: string, source?: ActionSource): ChangeStatus;
};

export type ChoiceCardOptions = {
  selection?: ChoiceCardSelection;
  value?: readonly string[];
  defaultValue?: readonly string[];
  disabled?: boolean;
  disabledKeys?: readonly string[];
  items: readonly ChoiceCardItem[];
  onValueChange?: (keys: readonly string[], details: ActionDetails) => void;
};

export const choiceCardPrimitive = definePrimitive<ChoiceCardState, ChoiceCardActions>()({
  parts: ["root", "label", "hint", "item", "indicator", "title", "description", "price", "badge", "icon", "content"],
});

export function sameChoiceKeys(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((key, index) => key === b[index]);
}

export function sameChoiceItems(a: readonly ChoiceCardItem[], b: readonly ChoiceCardItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (!left || !right) return false;
    if (
      left.value !== right.value ||
      left.label !== right.label ||
      left.title !== right.title ||
      left.description !== right.description ||
      left.price !== right.price ||
      left.compareAt !== right.compareAt ||
      left.badge !== right.badge ||
      left.icon !== right.icon ||
      left.disabled !== right.disabled ||
      left.detail !== right.detail
    ) {
      return false;
    }
  }
  return true;
}

/** Keeps known keys, drops duplicates, and keeps a single choice to one key. */
export function normalizeChoiceKeys(
  keys: readonly string[] | undefined,
  selection: ChoiceCardSelection,
  items: readonly ChoiceCardItem[],
): string[] {
  if (!keys || keys.length === 0) return [];
  const valid = items.length > 0 ? new Set(items.map((item) => item.value)) : undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    if (valid && !valid.has(key)) continue;
    seen.add(key);
    result.push(key);
    if (selection === "single") break;
  }
  return result;
}

export type ChoiceToggleResult = {
  status: ChangeStatus;
  next: readonly string[];
  changed: boolean;
};

/** A touch that changes the selection ticks. Agent and API calls stay quiet. */
export function shouldHapticSelection(source: ActionSource, status: ChangeStatus, changed: boolean): boolean {
  return source === "user" && changed && (status === "accepted" || status === "requested");
}

/**
 * How the check moves. The first paint rests, so a card that mounts selected does not pop.
 * Later selection springs in; clearing it fades. Reduced motion always rests.
 */
export function indicatorMotion(input: {
  reduced: boolean;
  selected: boolean;
  seen: boolean;
}):
  | { kind: "rest"; opacity: number; scale: number }
  | { kind: "spring"; opacity: number; scale: number; fromScale: number }
  | { kind: "fade"; opacity: number; scale: number } {
  if (!input.seen || input.reduced) {
    return { kind: "rest", opacity: input.selected ? 1 : 0, scale: 1 };
  }
  if (input.selected) return { kind: "spring", opacity: 1, scale: 1, fromScale: 0.92 };
  return { kind: "fade", opacity: 0, scale: 1 };
}

export function createChoiceCardModel(options: () => ChoiceCardOptions) {
  return createChoiceCardStore(options);
}

export function createChoiceCardStore(options: () => ChoiceCardOptions) {
  const initial = options();
  const snapshot = createSnapshotStore(
    normalizeChoiceKeys(initial.defaultValue, initial.selection ?? "single", initial.items),
  );

  const get = (): string[] => {
    const current = options();
    const selection = current.selection ?? "single";
    return normalizeChoiceKeys(current.value ?? snapshot.getSnapshot(), selection, current.items);
  };

  function isDisabled(current: ChoiceCardOptions, key: string, item: ChoiceCardItem | undefined): boolean {
    return Boolean(current.disabled || item?.disabled || current.disabledKeys?.includes(key));
  }

  function commit(next: string[], source: ActionSource, changed: boolean): ChangeStatus {
    if (!changed) return "accepted";
    const current = options();
    const details = actionDetails(source);
    current.onValueChange?.(next, details);
    if (details.defaultPrevented) return "refused";
    if (current.value !== undefined) return sameChoiceKeys(get(), next) ? "accepted" : "requested";
    snapshot.set(next);
    return "accepted";
  }

  function change(key: string, source: ActionSource, mode: "select" | "toggle"): ChoiceToggleResult {
    const current = options();
    const selection = current.selection ?? "single";
    const item = current.items.find((entry) => entry.value === key);
    if (!item) return { status: "unavailable", next: get(), changed: false };
    if (isDisabled(current, key, item)) return { status: "disabled", next: get(), changed: false };
    const selected = get();
    const exists = selected.includes(key);
    let next: string[];
    if (selection === "single") {
      // Choosing the selected radio again changes nothing and does not clear it.
      next = [key];
    } else if (mode === "select") {
      next = exists ? selected : [...selected, key];
    } else {
      next = exists ? selected.filter((entry) => entry !== key) : [...selected, key];
    }
    const changed = !sameChoiceKeys(selected, next);
    const status = commit(next, source, changed);
    return { status, next: changed ? next : selected, changed };
  }

  function select(key: string, source: ActionSource = "api") {
    return change(key, source, "select");
  }

  function toggle(key: string, source: ActionSource = "api") {
    return change(key, source, "toggle");
  }

  return {
    snapshot,
    get,
    select,
    toggle,
    actions: {
      select: (key, source) => select(key, source).status,
      toggle: (key, source) => toggle(key, source).status,
    } satisfies ChoiceCardActions,
  };
}
