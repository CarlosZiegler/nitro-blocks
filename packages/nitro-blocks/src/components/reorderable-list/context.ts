import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import type { ViewRef } from "nitro-ui-renderer";
import { createParts, type PartProps, type PartStyleResolver } from "../../parts";
import type { ResolvedThemeTokens } from "../../theme";
import type { DragPhase, NativeDragSource } from "../../native/reorder/drag-source-host";
import type { AccessibilityAction } from "../../native/semantics/NativeSemanticsView.nitro";
import type { ReorderableItem, ReorderModel } from "./primitive";
import type { ReorderableListPart, ReorderableListStyles } from "./styles";

/** What the drag surface needs from mounted items: their views, and their drags. */
export type ReorderSurfaceApi = {
  /** Records the view of a mounted item for drop targeting; returns the unregister function. */
  register(key: string, view: ViewRef): () => void;
  drag(key: string, source: NativeDragSource | null, phase: DragPhase, x: number, y: number): void;
};

export type ReorderableInstance = {
  family: "reorderableList" | "reorderableGrid";
  tokens: ResolvedThemeTokens;
  style: PartStyleResolver<ReorderableListPart>;
  styles?: ReorderableListStyles;
  model: ReorderModel;
  surface: ReorderSurfaceApi;
  disabled: boolean;
  reducedMotion: boolean;
  /** Seconds a finger rests on an item before it lifts; negative when only handles start drags. */
  itemPressDuration: number;
  /** A grid's edit mode is on. */
  editing: boolean;
  /** Rock the items, the cue of a grid's edit mode. */
  jiggle: boolean;
  accessibilityActions(key: string): AccessibilityAction[];
};

export const parts = createParts<ReorderableListPart, ReorderableInstance>("ReorderableList");

/** One item's identity inside a recycled cell, and whether it renders as the floating preview. */
export type ItemScope = { item: ReorderableItem; index: number; preview: boolean };
export const ItemContext = createContext<ItemScope | undefined>(undefined);

export function useItemScope(name: string): ItemScope {
  const scope = useContext(ItemContext);
  if (!scope) throw new Error(`${name} must be rendered by renderItem.`);
  return scope;
}

/** Whether `key` is the dragged item, and whether any item is dragged, without re-rendering every cell per move. */
export function useDragFlags(model: ReorderModel, key: string) {
  const active = useSyncExternalStore(
    model.session.subscribe,
    () => model.session.getSnapshot()?.key === key,
  );
  const dragging = useSyncExternalStore(model.session.subscribe, () => model.session.getSnapshot() !== undefined);
  return { active, dragging };
}

/** Resolve a part's style inside `ReorderableList.Root`, for custom children that opt in with `part`. */
export function useReorderableListPart(props: PartProps<ReorderableListPart>, defaultPart: ReorderableListPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

export type ItemRenderer<Item> = (item: Item, info: { index: number; preview: boolean }) => ReactNode;
