import { definePrimitive, type ActionDetails, type ActionSource, type ChangeStatus } from "../../core";

/** `plain` is a short label; `rich` adds a title, longer text and an optional action, and persists. */
export type TooltipVariant = "plain" | "rich";

/**
 * Why a tooltip opened or closed: `long-press`, `hover` and `focus` reveal it; `timeout` (the
 * touch or pointer delay ran out), `overlay` (a press outside it), `escape` and `action` (its action
 * ran) hide it. Controller and agent calls leave it out.
 */
export type TooltipChangeReason = "long-press" | "hover" | "focus" | "timeout" | "overlay" | "escape" | "action";

export interface TooltipChangeDetails extends ActionDetails {
  readonly reason?: TooltipChangeReason;
}

export type TooltipState = { open: boolean; disabled: boolean; variant: TooltipVariant };
export type TooltipActions = {
  open(source?: ActionSource): ChangeStatus;
  close(source?: ActionSource): ChangeStatus;
};

export const tooltipPrimitive = definePrimitive<TooltipState, TooltipActions>()({
  parts: ["trigger", "content", "title", "text", "action"],
});

/** Milliseconds. */
export type TooltipTiming = {
  /** Before a hovering pointer or keyboard focus reveals the tooltip. */
  delay: number;
  /** Before it hides once the pointer leaves or focus moves away. */
  closeDelay: number;
  /** How long a tooltip revealed by a long press stays after the finger lifts. */
  touchDuration: number;
  /** A persistent tooltip stays until a press outside it, Escape or its action. */
  persistent: boolean;
};

export const defaultTooltipTiming: Omit<TooltipTiming, "persistent"> = {
  delay: 500,
  closeDelay: 150,
  touchDuration: 1500,
};

/** After one tooltip hides, the next opens without its delay for this long (ms). */
export const tooltipWarmWindow = 400;

type Timers = {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
  now(): number;
};

const systemTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

/** Shared across tooltips so moving from one to the next skips the delay. */
const warmth = { shown: 0, hiddenAt: Number.NEGATIVE_INFINITY };

export type TooltipReveal = "long-press" | "hover" | "focus";

/**
 * The timing of one tooltip, free of React and native code. It decides when hover, focus and a
 * long press show the tooltip and when it hides again, and calls `show`/`hide` with the reason.
 * `hide` is only called for a tooltip this intent showed.
 */
export function createTooltipIntent(
  read: () => TooltipTiming,
  show: (reason: TooltipReveal) => void,
  hide: (reason: TooltipChangeReason) => void,
  timers: Timers = systemTimers,
) {
  const reveals = new Set<TooltipReveal>();
  let pending: unknown;
  let showing = false;

  function cancel() {
    if (pending !== undefined) timers.clear(pending);
    pending = undefined;
  }

  function reveal(reason: TooltipReveal, immediate: boolean) {
    cancel();
    if (showing) return;
    const warm = warmth.shown > 0 || timers.now() - warmth.hiddenAt < tooltipWarmWindow;
    const open = () => {
      pending = undefined;
      showing = true;
      warmth.shown += 1;
      show(reason);
    };
    if (immediate || warm || read().delay <= 0) open();
    else pending = timers.set(open, read().delay);
  }

  function conceal(reason: TooltipChangeReason, after: number) {
    cancel();
    if (!showing) return;
    const close = () => {
      pending = undefined;
      finish(reason);
    };
    if (after <= 0) close();
    else pending = timers.set(close, after);
  }

  function finish(reason: TooltipChangeReason) {
    if (!showing) return;
    showing = false;
    warmth.shown = Math.max(0, warmth.shown - 1);
    warmth.hiddenAt = timers.now();
    reveals.clear();
    hide(reason);
  }

  function leave(reveal: TooltipReveal) {
    reveals.delete(reveal);
    if (reveals.size > 0) return;
    if (showing && read().persistent) return;
    if (showing) conceal("timeout", read().closeDelay);
    else cancel();
  }

  return {
    get showing() {
      return showing;
    },
    hoverChange(inside: boolean) {
      if (inside) {
        reveals.add("hover");
        reveal("hover", false);
      } else leave("hover");
    },
    focusChange(focused: boolean) {
      if (focused) {
        reveals.add("focus");
        reveal("focus", false);
      } else leave("focus");
    },
    longPress() {
      reveals.add("long-press");
      reveal("long-press", true);
    },
    longPressEnd() {
      reveals.delete("long-press");
      if (!showing || read().persistent || reveals.size > 0) return;
      conceal("timeout", read().touchDuration);
    },
    /** The tooltip was opened or closed from outside, e.g. by its controller or a press outside it. */
    sync(open: boolean) {
      if (open === showing) return;
      cancel();
      if (open) {
        showing = true;
        warmth.shown += 1;
      } else {
        showing = false;
        warmth.shown = Math.max(0, warmth.shown - 1);
        warmth.hiddenAt = timers.now();
        reveals.clear();
      }
    },
    dismiss(reason: TooltipChangeReason) {
      cancel();
      finish(reason);
    },
    dispose() {
      cancel();
      if (showing) {
        showing = false;
        warmth.shown = Math.max(0, warmth.shown - 1);
        warmth.hiddenAt = timers.now();
      }
    },
  };
}

/** Attach the reason to the details an `onOpenChange` handler receives. */
export function withReason<Details extends ActionDetails>(details: Details, reason: TooltipChangeReason | undefined) {
  if (reason !== undefined) Object.defineProperty(details, "reason", { value: reason, enumerable: true });
  return details as Details & { readonly reason?: TooltipChangeReason };
}
