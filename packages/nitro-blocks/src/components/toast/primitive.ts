import type { SharedViewProps } from "nitro-ui-renderer";
import type { Confirmation } from "../../agent/registry";
import {
  actionDetails,
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";

export type ToastIntent = "default" | "accent" | "success" | "warning" | "danger";
export type ToastVariant = ToastIntent | "info" | "error";
export type ToastPlacement = "top" | "bottom";

export function resolveToastRegionLayout(
  placement: ToastPlacement,
  offset: number,
  partLayout: SharedViewProps["layout"],
  layout: SharedViewProps["layout"],
  avoid: { top: number; left: number; bottom: number; right: number } = { top: 0, left: 0, bottom: 0, right: 0 },
): NonNullable<SharedViewProps["layout"]> {
  const overrides = { ...partLayout, ...layout };
  // The overlay region (one side of a separating fold) moves the region's numeric edges inward.
  if (typeof overrides.left === "number") overrides.left += avoid.left;
  if (typeof overrides.right === "number") overrides.right += avoid.right;
  if (overrides.top !== undefined || overrides.bottom !== undefined) {
    if (typeof overrides.top === "number") overrides.top += avoid.top;
    if (typeof overrides.bottom === "number") overrides.bottom += avoid.bottom;
    return overrides;
  }
  // An explicit `undefined` on the placement edge must not erase the default offset.
  return { ...overrides, [placement]: offset + avoid[placement] };
}

export function resolveToastIntent(variant: ToastVariant): ToastIntent {
  if (variant === "info") return "default";
  if (variant === "error") return "danger";
  return variant;
}
export type ToastSize = "content";

export interface ToastActionConfig {
  id: string;
  label: string;
  disabled?: boolean;
  keepOpen?: boolean;
  confirm?: Confirmation;
  onPress(details: ActionDetails): void;
}

export interface ToastInput {
  id?: string;
  message: string;
  intent?: ToastIntent;
  variant?: ToastVariant;
  icon?: string;
  durationMs?: number;
  persistent?: boolean;
  secret?: boolean;
  dismissLabel?: string;
  action?: ToastActionConfig;
  onDismiss?(details: ActionDetails): void;
}

export interface ToastRecord {
  readonly id: string;
  readonly revision: number;
  readonly message: string;
  readonly variant: ToastVariant;
  readonly intent: ToastIntent;
  readonly icon?: string;
  readonly source: ActionSource;
  readonly durationMs: number | null;
  readonly secret?: boolean;
  readonly dismissLabel?: string;
  readonly action?: ToastActionConfig;
  readonly onDismiss?: (details: ActionDetails) => void;
}

export type ToastState = {
  count: number;
  hasError: boolean;
  glass: boolean;
  hasAction: boolean;
};

export interface ToastActions {
  show(input: ToastInput, source?: ActionSource): string;
  dismiss(id: string, source?: ActionSource): ActionStatus;
  dismissAll(source?: ActionSource): void;
  pressAction(id: string, actionId: string, source?: ActionSource): ActionStatus;
  getItems(): readonly ToastRecord[];
}

export interface Toaster extends ToastActions {
  subscribe(listener: () => void): () => void;
  getSnapshot(): readonly ToastRecord[];
  dispose(): void;
}

export interface ToasterOptions {
  maxVisible?: number;
  schedule?: (callback: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
}

export const toastPrimitive = definePrimitive<ToastState, ToastActions>()({
  parts: ["region", "item", "icon", "message", "action", "dismiss"],
});

/** Reading time grows with length; an actionable toast gives enough time to react. */
export function toastDurationMs(message: string, hasAction: boolean): number {
  const reading = Math.min(7000, 2500 + message.length * 40);
  return hasAction ? Math.max(reading, 5000) : reading;
}

export function toastIdentity(toast: Pick<ToastRecord, "id" | "revision">, agentId?: string): string {
  return `${agentId ?? toast.id}#${toast.revision}`;
}

export function toastAnnouncementKey(toast: Pick<ToastRecord, "id" | "revision">): string {
  return `${toast.id}#${toast.revision}`;
}

/** A rendered toast. `leaving` ones are already gone from the store and only fade out. */
export interface ToastPresence {
  readonly toast: ToastRecord;
  readonly leaving: boolean;
}

/**
 * The toasts to draw after the store changed. A removed toast stays in its slot as `leaving` while
 * `keepLeaving` (motion is allowed); a toast shown again with its id comes back to life in place;
 * new ids join in store order.
 */
export function mergeToastPresence(
  previous: readonly ToastPresence[],
  items: readonly ToastRecord[],
  keepLeaving: boolean,
): ToastPresence[] {
  const live = new Map(items.map((toast) => [toast.id, toast]));
  const placed = new Set<string>();
  const next: ToastPresence[] = [];
  for (const entry of previous) {
    const current = live.get(entry.toast.id);
    if (current) {
      placed.add(current.id);
      next.push(current === entry.toast && !entry.leaving ? entry : { toast: current, leaving: false });
    } else if (keepLeaving) {
      next.push(entry.leaving ? entry : { toast: entry.toast, leaving: true });
    }
  }
  for (const toast of items) {
    if (!placed.has(toast.id)) next.push({ toast, leaving: false });
  }
  return next;
}

/** Drop toasts whose exit finished. A toast that came back in the meantime stays. */
export function withoutLeftToasts(
  presence: readonly ToastPresence[],
  left: ReadonlySet<string>,
): ToastPresence[] {
  return presence.filter((entry) => !(entry.leaving && left.has(entry.toast.id)));
}

export function createToaster(options: ToasterOptions = {}): Toaster {
  const maxVisible = Math.max(1, options.maxVisible ?? 3);
  const schedule = options.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = options.cancel ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let items: readonly ToastRecord[] = [];
  let sequence = 0;
  const listeners = new Set<() => void>();
  const timers = new Map<string, { handle?: unknown }>();

  function emit() {
    for (const listener of listeners) listener();
  }

  function clearTimer(id: string) {
    const timer = timers.get(id);
    if (!timer) return;
    timers.delete(id);
    if ("handle" in timer) cancel(timer.handle);
  }

  function scheduleDismiss(record: ToastRecord) {
    clearTimer(record.id);
    if (record.durationMs === null || record.durationMs <= 0 || !Number.isFinite(record.durationMs)) {
      return;
    }
    const timer: { handle?: unknown } = {};
    timers.set(record.id, timer);
    timer.handle = schedule(() => {
      if (timers.get(record.id) !== timer) return;
      timers.delete(record.id);
      remove(record.id, "api");
    }, record.durationMs);
  }

  function remove(id: string, source: ActionSource): ActionStatus {
    const existing = items.find((item) => item.id === id);
    if (!existing) return "unavailable";
    const details = actionDetails(source);
    existing.onDismiss?.(details);
    if (details.defaultPrevented) return "refused";
    if (!items.includes(existing)) return "accepted";
    clearTimer(id);
    items = items.filter((item) => item.id !== id);
    emit();
    return "accepted";
  }

  function show(input: ToastInput, source: ActionSource = "api"): string {
    const variant = input.intent ?? input.variant ?? "default";
    const intent = resolveToastIntent(variant);
    const durationMs = input.persistent
      ? null
      : (input.durationMs ?? toastDurationMs(input.message, Boolean(input.action)));

    // Deduplicate identical passive messages so burst errors restart their timer without stacking.
    if (!input.action && input.id === undefined) {
      const same = items.find(
        (item) => !item.action && item.message === input.message && item.intent === intent && item.icon === input.icon,
      );
      if (same) {
        scheduleDismiss(same);
        return same.id;
      }
    }

    const revision = ++sequence;
    const id = input.id ?? `toast-${revision}`;
    const record: ToastRecord = {
      id,
      revision,
      message: input.message,
      variant,
      intent,
      icon: input.icon,
      source,
      durationMs,
      secret: input.secret,
      dismissLabel: input.dismissLabel,
      action: input.action,
      onDismiss: input.onDismiss,
    };

    // Updating a toast by id keeps its place in the stack; only a new id joins the end.
    if (items.some((item) => item.id === id)) {
      items = items.map((item) => (item.id === id ? record : item));
      scheduleDismiss(record);
      emit();
      return id;
    }
    const next = [...items, record];
    if (next.length > maxVisible) {
      const evicted = next.slice(0, next.length - maxVisible);
      for (const item of evicted) clearTimer(item.id);
      items = next.slice(-maxVisible);
    } else {
      items = next;
    }
    scheduleDismiss(record);
    emit();
    return id;
  }

  function dismiss(id: string, source: ActionSource = "api"): ActionStatus {
    return remove(id, source);
  }

  function dismissAll(source: ActionSource = "api") {
    for (const item of [...items]) {
      remove(item.id, source);
    }
  }

  function pressAction(
    id: string,
    actionId: string,
    source: ActionSource = "api",
  ): ActionStatus {
    const record = items.find((item) => item.id === id);
    if (!record?.action || record.action.id !== actionId) return "unavailable";
    const status = activate(record.action.disabled ?? false, source, record.action.onPress);
    if (status === "accepted" && !record.action.keepOpen && items.includes(record)) {
      clearTimer(id);
      items = items.filter((item) => item.id !== id);
      emit();
    }
    return status;
  }

  return {
    show,
    dismiss,
    dismissAll,
    pressAction,
    getItems: () => items,
    getSnapshot: () => items,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      for (const id of [...timers.keys()]) clearTimer(id);
      items = [];
      listeners.clear();
    },
  };
}
