import {
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";
import { actionDetails } from "../../core/action-details";
import { createSnapshotStore } from "../../core/value-store";

/** One record of a reorderable collection. `key` comes from the record id, never from its index. */
export type ReorderableItem = {
  key: string;
  /** The spoken and agent name of the item. */
  label: string;
  /** A disabled item stays where it is; others can still move around it. */
  disabled?: boolean;
};

/** Where an item goes, named by a neighbour's key so the target survives index shifts. */
export type ReorderTarget = { before: string } | { after: string } | "start" | "end";

/** What asked for the move: a drag, a VoiceOver or TalkBack action, or a controller or agent command. */
export type ReorderReason = "drag" | "accessibilityAction" | "command";
/**
 * Why a move or a drag ended without a new order: the person or a command cancelled it, the owner
 * refused it, or the dragged item (or its target) left the collection.
 */
export type ReorderCancelReason = "cancel" | "refused" | "itemRemoved";

/** A requested or committed move. */
export type ReorderMove = {
  key: string;
  /** Index before the move. */
  from: number;
  /** Index after the move. */
  to: number;
  /** The item right before the moved one in the new order. */
  previousKey: string | undefined;
  /** The item right after the moved one in the new order. */
  nextKey: string | undefined;
  /** The whole new order. */
  order: readonly string[];
};

export interface ReorderDetails extends ActionDetails {
  readonly reason: ReorderReason;
}
export type ReorderOutcome = { source: ActionSource; reason: ReorderReason };
export type ReorderCancel = { key: string; source: ActionSource; reason: ReorderCancelReason };

/** The collection a reorder model reads on every operation, so it never acts on stale props. */
export type ReorderOptions = {
  items: readonly ReorderableItem[];
  /** Controlled order of keys. Keys missing from `items` are ignored; new items go to the end. */
  order?: readonly string[];
  /** Initial order of an uncontrolled collection. Defaults to the order of `items`. */
  defaultOrder?: readonly string[];
  disabled?: boolean;
  /** Before the order changes. `details.preventDefault()` refuses the move. */
  onReorderRequest?(move: ReorderMove, details: ReorderDetails): void;
  /** Once per accepted move: at once when uncontrolled, after the owner renders the new `order` when controlled. */
  onReorderCommit?(move: ReorderMove, outcome: ReorderOutcome): void;
  /** A drag ended where it started or was cancelled, the owner refused a move, or the item left. */
  onReorderCancel?(cancel: ReorderCancel): void;
};

export type ReorderableListActions = {
  moveBefore(key: string, beforeKey: string, source?: ActionSource): ChangeStatus;
  moveAfter(key: string, afterKey: string, source?: ActionSource): ChangeStatus;
  moveToStart(key: string, source?: ActionSource): ChangeStatus;
  moveToEnd(key: string, source?: ActionSource): ChangeStatus;
  /** Ends the drag in progress, which puts the item back. */
  cancel(source?: ActionSource): ActionStatus;
};

/** A drag in progress: which item, who started it, and where it would land now. */
export type ReorderSession = {
  key: string;
  source: ActionSource;
  target: ReorderTarget | undefined;
};

export type ReorderableListState = {
  disabled: boolean;
  /** An item is being dragged. */
  dragging: boolean;
  /** This item is the one being dragged (item parts only). */
  active: boolean;
  /** A grid's edit mode is on. */
  editing: boolean;
  /** Edit mode shows an outline because items do not rock (reduced motion or `jiggle` off). */
  outlined: boolean;
};

export const reorderableListPrimitive = definePrimitive<ReorderableListState, ReorderableListActions>()({
  parts: ["root", "item", "handle", "dropIndicator", "preview"],
});

/** The keys of `items` in `order`: unknown and repeated keys drop out, new items join at the end. */
export function resolveOrder(items: readonly ReorderableItem[], order: readonly string[] | undefined) {
  if (order === undefined) return items.map((item) => item.key);
  const known = new Set(items.map((item) => item.key));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of order) {
    if (known.has(key) && !seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  for (const item of items) if (!seen.has(item.key)) result.push(item.key);
  return result;
}

function sameOrder(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/** The shown order keeps the requested sequence among the items both share. */
function honours(shown: readonly string[], requested: readonly string[]) {
  const inShown = new Set(shown);
  const inRequest = new Set(requested);
  return sameOrder(
    shown.filter((key) => inRequest.has(key)),
    requested.filter((key) => inShown.has(key)),
  );
}

/** The order after placing `key` at `target`, or undefined when the target is not in the order. */
function placeKey(order: readonly string[], key: string, target: ReorderTarget): string[] | undefined {
  const rest = order.filter((entry) => entry !== key);
  if (target === "start") return [key, ...rest];
  if (target === "end") return [...rest, key];
  const neighbour = "before" in target ? target.before : target.after;
  if (neighbour === key) return undefined;
  const index = rest.indexOf(neighbour);
  if (index < 0) return undefined;
  const at = "before" in target ? index : index + 1;
  return [...rest.slice(0, at), key, ...rest.slice(at)];
}

/**
 * The targets an assistive action can reach from `key`: one step back or forward, or either end.
 * An edge item gets no action that would leave it in place.
 */
export function reorderNeighbors(order: readonly string[], key: string) {
  const index = order.indexOf(key);
  if (index < 0) return {};
  const previous = order[index - 1];
  const next = order[index + 1];
  return {
    previous: previous === undefined ? undefined : ({ before: previous } as const),
    next: next === undefined ? undefined : ({ after: next } as const),
    start: index > 0 ? ("start" as const) : undefined,
    end: index < order.length - 1 ? ("end" as const) : undefined,
  };
}

/**
 * The one reorder operation of the family. Drags, VoiceOver and TalkBack actions, the controller
 * and the agent all move items through `move` or a drag session that ends in it, and the tests
 * drive the same object.
 */
export function createReorder(
  read: () => ReorderOptions,
  /** Asks the component to render, so a controlled request settles even if the owner ignores it. */
  requestRender: () => void = () => {},
) {
  const initial = read();
  const local = createSnapshotStore<readonly string[]>(resolveOrder(initial.items, initial.defaultOrder));
  const session = createSnapshotStore<ReorderSession | undefined>(undefined);
  let pending: { move: ReorderMove; outcome: ReorderOutcome } | undefined;

  const order = () => {
    const options = read();
    return resolveOrder(options.items, options.order ?? local.getSnapshot());
  };
  const itemFor = (key: string) => read().items.find((item) => item.key === key);
  const cancelEvent = (key: string, source: ActionSource, reason: ReorderCancelReason) => {
    read().onReorderCancel?.({ key, source, reason });
  };

  function move(key: string, target: ReorderTarget, source: ActionSource, reason: ReorderReason): ChangeStatus {
    const options = read();
    if (options.disabled) return "disabled";
    const item = itemFor(key);
    if (!item) return "unavailable";
    if (item.disabled) return "disabled";
    const current = order();
    const next = placeKey(current, key, target);
    if (!next) return "unavailable";
    if (sameOrder(next, current)) return "accepted";
    const to = next.indexOf(key);
    const change: ReorderMove = {
      key,
      from: current.indexOf(key),
      to,
      previousKey: next[to - 1],
      nextKey: next[to + 1],
      order: next,
    };
    const details = Object.assign(actionDetails(source), { reason }) as ReorderDetails;
    options.onReorderRequest?.(change, details);
    if (details.defaultPrevented) {
      cancelEvent(key, source, "refused");
      return "refused";
    }
    const outcome = { source, reason };
    if (options.order !== undefined) {
      // A newer request replaces one the owner has not answered.
      if (pending) cancelEvent(pending.move.key, pending.outcome.source, "refused");
      pending = { move: change, outcome };
      requestRender();
      return "requested";
    }
    local.set(next);
    options.onReorderCommit?.(change, outcome);
    return "accepted";
  }

  function end(reason: ReorderCancelReason, source?: ActionSource): ActionStatus {
    const active = session.getSnapshot();
    if (!active) return "unavailable";
    session.set(undefined);
    cancelEvent(active.key, source ?? active.source, reason);
    return "accepted";
  }

  return {
    /** The order shown now. */
    order,
    /** The uncontrolled order, for rendering. */
    local,
    /** The drag in progress, for rendering. */
    session,
    move,
    /** The order a controlled move is waiting for the owner to render. */
    pendingOrder: () => pending?.move.order,
    /** Starts a drag of `key`. One drag at a time. */
    begin(key: string, source: ActionSource): ActionStatus {
      if (read().disabled) return "disabled";
      const item = itemFor(key);
      if (!item) return "unavailable";
      if (item.disabled) return "disabled";
      if (session.getSnapshot()) return "unavailable";
      session.set({ key, source, target: undefined });
      return "accepted";
    },
    /** Where the dragged item would land now. `undefined` means back where it started. */
    retarget(target: ReorderTarget | undefined) {
      const active = session.getSnapshot();
      if (!active) return;
      const same =
        active.target === target ||
        (typeof active.target === "object" &&
          typeof target === "object" &&
          JSON.stringify(active.target) === JSON.stringify(target));
      if (!same) session.set({ ...active, target });
    },
    /** Ends the drag at its current target. A drop where it started cancels it. */
    drop(source: ActionSource): ChangeStatus {
      const active = session.getSnapshot();
      if (!active) return "unavailable";
      session.set(undefined);
      const current = order();
      const next = active.target === undefined ? current : placeKey(current, active.key, active.target);
      if (!next || sameOrder(next, current)) {
        cancelEvent(active.key, source, "cancel");
        return "unavailable";
      }
      return move(active.key, active.target ?? "end", source, "drag");
    },
    /** Ends the drag without moving the item. */
    cancel(source: ActionSource, reason: ReorderCancelReason = "cancel"): ActionStatus {
      return end(reason, source);
    },
    /**
     * Run after every commit of the component: settles a controlled request against the `order`
     * the owner rendered in reply,
     * ends a drag whose item or target left, and drops removed keys from the uncontrolled order.
     */
    reconcile() {
      const options = read();
      const keys = new Set(options.items.map((item) => item.key));
      // The owner answers in the render that follows its request: the new order commits, the
      // same or another order refuses, and a removed item ends it. Nothing waits for a later change.
      if (pending) {
        const { move: requested, outcome } = pending;
        pending = undefined;
        const shown = order();
        if (!keys.has(requested.key)) cancelEvent(requested.key, outcome.source, "itemRemoved");
        else if (honours(shown, requested.order)) {
          // Other items may have come or gone in the same render; report the order as shown.
          const to = shown.indexOf(requested.key);
          options.onReorderCommit?.(
            { ...requested, to, previousKey: shown[to - 1], nextKey: shown[to + 1], order: shown },
            outcome,
          );
        } else cancelEvent(requested.key, outcome.source, "refused");
      }
      const active = session.getSnapshot();
      if (active) {
        const target = active.target;
        const neighbour = typeof target === "object" ? ("before" in target ? target.before : target.after) : undefined;
        if (!keys.has(active.key) || (neighbour !== undefined && !keys.has(neighbour))) end("itemRemoved");
      }
      if (options.order === undefined) {
        const kept = resolveOrder(options.items, local.getSnapshot());
        if (!sameOrder(kept, local.getSnapshot())) local.set(kept);
      }
    },
  };
}

export type ReorderModel = ReturnType<typeof createReorder>;

/** Agent arguments: the item and the neighbour it goes before or after. */
export function isMovePair(input: unknown): input is { key: string; target: string } {
  if (typeof input !== "object" || input === null) return false;
  const value = input as Record<string, unknown>;
  return typeof value.key === "string" && typeof value.target === "string";
}

/** Agent arguments: the item that goes to an end. */
export function isMoveKey(input: unknown): input is { key: string } {
  if (typeof input !== "object" || input === null) return false;
  return typeof (input as Record<string, unknown>).key === "string";
}
