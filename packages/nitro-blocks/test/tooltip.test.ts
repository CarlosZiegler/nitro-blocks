import { expect, test } from "bun:test";
import {
  createTooltipIntent,
  defaultTooltipTiming,
  tooltipWarmWindow,
  withReason,
  type TooltipTiming,
} from "../src/components/tooltip/primitive";
import { actionDetails } from "../src/core";
import { floatingMotion } from "../src/native/presentation/floating-motion";
import { joinHints } from "../src/native/semantics/augment";
import { defaultTokens, resolveThemeTokens } from "../src/theme/tokens";

let epoch = 0;

function clock() {
  // Each clock starts far after the last, so warmth from another test never carries over.
  epoch += 10_000_000;
  let now = epoch;
  const queue: { at: number; run: () => void; id: number }[] = [];
  let next = 0;
  return {
    set(run: () => void, ms: number) {
      const id = ++next;
      queue.push({ at: now + ms, run, id });
      return id;
    },
    clear(handle: unknown) {
      const index = queue.findIndex((entry) => entry.id === handle);
      if (index >= 0) queue.splice(index, 1);
    },
    now: () => now,
    advance(ms: number) {
      const target = now + ms;
      for (;;) {
        const due = queue.filter((entry) => entry.at <= target).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        queue.splice(queue.indexOf(due), 1);
        now = due.at;
        due.run();
      }
      now = target;
    },
  };
}

function intent(timing: Partial<TooltipTiming> = {}, timers = clock()) {
  const log: string[] = [];
  const read = () => ({ ...defaultTooltipTiming, persistent: false, ...timing });
  const tooltip = createTooltipIntent(read, (reason) => log.push(`show:${reason}`), (reason) => log.push(`hide:${reason}`), timers);
  return { tooltip, log, timers };
}

test("hover reveals after the delay and hides after the close delay", () => {
  const { tooltip, log, timers } = intent();
  tooltip.hoverChange(true);
  timers.advance(499);
  expect(log).toEqual([]);
  timers.advance(1);
  expect(log).toEqual(["show:hover"]);
  tooltip.hoverChange(false);
  timers.advance(149);
  expect(log).toEqual(["show:hover"]);
  timers.advance(1);
  expect(log).toEqual(["show:hover", "hide:timeout"]);
  timers.advance(tooltipWarmWindow + 1);
});

test("a pointer that leaves before the delay never shows the tooltip", () => {
  const { tooltip, log, timers } = intent();
  tooltip.hoverChange(true);
  timers.advance(300);
  tooltip.hoverChange(false);
  timers.advance(1_000);
  expect(log).toEqual([]);
});

test("a long press shows at once and hides a while after the finger lifts", () => {
  const { tooltip, log, timers } = intent();
  tooltip.longPress();
  expect(log).toEqual(["show:long-press"]);
  tooltip.longPressEnd();
  timers.advance(1_499);
  expect(log).toEqual(["show:long-press"]);
  timers.advance(1);
  expect(log).toEqual(["show:long-press", "hide:timeout"]);
  timers.advance(tooltipWarmWindow + 1);
});

test("a persistent tooltip stays until it is dismissed", () => {
  const { tooltip, log, timers } = intent({ persistent: true });
  tooltip.longPress();
  tooltip.longPressEnd();
  tooltip.hoverChange(false);
  timers.advance(10_000);
  expect(log).toEqual(["show:long-press"]);
  tooltip.dismiss("overlay");
  expect(log).toEqual(["show:long-press", "hide:overlay"]);
  timers.advance(tooltipWarmWindow + 1);
});

test("focus and hover together keep it shown until both leave", () => {
  const { tooltip, log, timers } = intent();
  tooltip.focusChange(true);
  timers.advance(500);
  tooltip.hoverChange(true);
  tooltip.focusChange(false);
  timers.advance(1_000);
  expect(log).toEqual(["show:focus"]);
  tooltip.hoverChange(false);
  timers.advance(150);
  expect(log).toEqual(["show:focus", "hide:timeout"]);
  timers.advance(tooltipWarmWindow + 1);
});

test("moving from one tooltip to the next skips the delay while warm", () => {
  const timers = clock();
  const first = intent({}, timers);
  const second = intent({}, timers);
  first.tooltip.hoverChange(true);
  timers.advance(500);
  first.tooltip.hoverChange(false);
  timers.advance(150);
  second.tooltip.hoverChange(true);
  expect(second.log).toEqual(["show:hover"]);
  second.tooltip.hoverChange(false);
  timers.advance(150 + tooltipWarmWindow + 1);
  // Cold again: the delay applies.
  first.tooltip.hoverChange(true);
  expect(first.log).toEqual(["show:hover", "hide:timeout"]);
  timers.advance(500);
  expect(first.log).toEqual(["show:hover", "hide:timeout", "show:hover"]);
  first.tooltip.dispose();
  timers.advance(tooltipWarmWindow + 1);
});

test("sync follows an outside open or close without calling back", () => {
  const { tooltip, log, timers } = intent();
  tooltip.sync(true);
  expect(tooltip.showing).toBe(true);
  tooltip.hoverChange(false);
  timers.advance(150);
  expect(log).toEqual(["hide:timeout"]);
  tooltip.sync(true);
  tooltip.sync(false);
  expect(tooltip.showing).toBe(false);
  tooltip.dismiss("escape");
  expect(log).toEqual(["hide:timeout"]);
  timers.advance(tooltipWarmWindow + 1);
});

test("attaches the reason to change details and joins hints", () => {
  expect(withReason(actionDetails("user"), "hover").reason).toBe("hover");
  expect(joinHints("Double tap to archive", "Archive conversation")).toBe("Double tap to archive. Archive conversation");
  expect(joinHints(undefined, "Archive")).toBe("Archive");
  expect(joinHints("Own", undefined)).toBe("Own");
});

test("floating motion grows a tooltip from its arrow and keeps only the fade with reduced motion", () => {
  const resolved = resolveThemeTokens(defaultTokens.light);
  const tooltip = floatingMotion(resolved, false, "tooltip");
  const list = floatingMotion(resolved, false, "list");
  expect(tooltip.scale).toBeLessThan(list.scale);
  expect(tooltip.exitDuration).toBeLessThan(tooltip.enterDuration + 0.0001);
  expect(floatingMotion(resolved, true)).toMatchObject({ scale: 1, travel: 0, reduced: true, enterDampingRatio: 1 });
});
