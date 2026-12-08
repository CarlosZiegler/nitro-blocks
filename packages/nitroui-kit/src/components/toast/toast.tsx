import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import type { Controller } from "../../core";
import { notify, type HapticNotification } from "../../native/actions/haptics";
import { announce } from "../../native/semantics";
import { useOverlayInsets } from "../../native/presentation/overlay-region";
import { usePartStyles, useShallowStable } from "../../parts";
import { motionDuration, useTheme } from "../../theme";
import { ToastItem, ToastIcon, Message, Action, Dismiss } from "./toast-item";
import { LeavingContext, RegionContext, defaults, type ToastPart, type ToastSlot, type ToastStyles } from "./toast-context";
import { mergeToastPresence, resolveToastRegionLayout, toastAnnouncementKey, withoutLeftToasts, type ToastActions, type ToastIntent, type ToastPlacement, type ToastPresence, type ToastRecord, type ToastSize, type ToastState, type ToastVariant, type Toaster } from "./primitive";

export type ToastRegionProps = Pick<SharedViewProps, "layout"> & {
  toaster: Toaster;
  placement?: ToastPlacement;
  dismissLabel?: string;
  styles?: ToastStyles;
  api?: Controller<ToastActions>;
  onAnnounce?: (message: string, toast: ToastRecord) => void;
  renderItem?: (toast: ToastRecord) => ReactNode;
  children?: ReactNode;
};

const notificationForIntent: Partial<Record<ToastIntent, HapticNotification>> = {
  success: "success",
  warning: "warning",
  danger: "error",
};

function Region({
  toaster,
  placement = "bottom",
  dismissLabel = "Dismiss",
  styles,
  layout,
  api,
  onAnnounce,
  renderItem,
  children,
}: ToastRegionProps) {
  const theme = useTheme();
  const { tokens, material } = theme;
  const avoid = useOverlayInsets();
  const items = useSyncExternalStore(toaster.subscribe, toaster.getSnapshot, toaster.getSnapshot);
  const presence = useToastPresence(items, motionDuration(theme, "exit"));
  const track = useToastRepositioning(presence, theme.reducedMotion);
  const announced = useRef<Set<string>>(new Set());
  const announceRef = useRef(onAnnounce);
  useLayoutEffect(() => {
    announceRef.current = onAnnounce;
  });

  const controller = useMemo<ToastActions>(
    () => ({
      show: (input, source) => toaster.show(input, source),
      dismiss: (id, source = "api") => toaster.dismiss(id, source),
      dismissAll: (source = "api") => toaster.dismissAll(source),
      pressAction: (id, actionId, source = "api") => toaster.pressAction(id, actionId, source),
      getItems: () => toaster.getItems(),
    }),
    [toaster],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  useEffect(() => {
    const activeKeys = new Set(items.map((item) => toastAnnouncementKey(item)));
    for (const key of [...announced.current]) {
      if (!activeKeys.has(key)) announced.current.delete(key);
    }
    for (const toast of items) {
      const key = toastAnnouncementKey(toast);
      if (announced.current.has(key)) continue;
      announced.current.add(key);
      const haptic = notificationForIntent[toast.intent];
      if (toast.source === "user" && haptic) notify(haptic);
      if (announceRef.current) {
        announceRef.current(toast.message, toast);
      } else {
        announce(toast.message);
      }
    }
  }, [items]);

  const hasError = items.some((item) => item.intent === "danger");
  const { style } = usePartStyles<ToastPart, ToastVariant, ToastSize, ToastState>(
    tokens, hasError ? "danger" : "default", "content",
    { count: items.length, hasError, glass: material === "glass", hasAction: items.some((item) => !!item.action) },
    defaults, styles, "toast",
  );
  const regionStyle = style("region");
  const region = useShallowStable({ toaster, dismissLabel, styles, count: items.length, hasError, placement, track });
  if (presence.length === 0 && !children) return null;

  return (
    <RegionContext.Provider value={region}>
      <View
        layout={resolveToastRegionLayout(placement, tokens.spacing.lg, regionStyle.layout, layout, avoid)}
        style={regionStyle.style}
      >
        {children ??
          presence.map(({ toast, leaving }) => (
            // Keyed by id: an update in place keeps the item, so only a new toast enters.
            <LeavingContext.Provider key={toast.id} value={leaving}>
              {renderItem ? renderItem(toast) : <ToastItem toast={toast} />}
            </LeavingContext.Provider>
          ))}
      </View>
    </RegionContext.Provider>
  );
}

/**
 * The toasts to draw: the store's, plus removed ones kept in their slot for the `exit` fade.
 * Zero (reduced motion) drops them at once.
 */
function useToastPresence(items: readonly ToastRecord[], exit: number): readonly ToastPresence[] {
  const [state, setState] = useState(() => ({
    items,
    exit,
    presence: mergeToastPresence([], items, false),
  }));
  let presence = state.presence;
  if (state.items !== items || state.exit !== exit) {
    presence = mergeToastPresence(state.presence, items, exit > 0);
    setState({ items, exit, presence });
  }

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const leaving = new Set(presence.filter((entry) => entry.leaving).map((entry) => entry.toast.id));
    for (const [id, timer] of timers.current) {
      if (leaving.has(id)) continue;
      clearTimeout(timer);
      timers.current.delete(id);
    }
    for (const id of leaving) {
      if (timers.current.has(id)) continue;
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          setState((current) => ({ ...current, presence: withoutLeftToasts(current.presence, new Set([id])) }));
        }, exit * 1000),
      );
    }
  }, [presence, exit]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);
  return presence;
}

/**
 * After each commit, compare every item's slot with the last one and slide the items that moved
 * from where they were with the `snappy` spring. Reduced motion lets them jump.
 */
function useToastRepositioning(presence: readonly ToastPresence[], reducedMotion: boolean) {
  const slots = useRef(new Map<string, ToastSlot>());
  const tops = useRef(new Map<string, number>());
  const track = useMemo(
    () => (id: string, slot: ToastSlot) => {
      slots.current.set(id, slot);
      return () => {
        if (slots.current.get(id) === slot) slots.current.delete(id);
      };
    },
    [],
  );
  useLayoutEffect(() => {
    let active = true;
    // The renderer lays the region out after this commit; read the slots once it has.
    queueMicrotask(() => {
      if (!active) return;
      for (const [id, slot] of slots.current) {
        const top = slot.top();
        const before = tops.current.get(id);
        tops.current.set(id, top);
        if (!reducedMotion && before !== undefined && Math.abs(before - top) >= 0.5) {
          slot.shift(before - top);
        }
      }
      for (const id of tops.current.keys()) {
        if (!slots.current.has(id)) tops.current.delete(id);
      }
    });
    return () => {
      active = false;
    };
  }, [presence, reducedMotion]);
  return track;
}

export { useToastPart } from "./toast-context";
export const Toast = { Region, Item: ToastItem, Icon: ToastIcon, Message, Action, Dismiss };
