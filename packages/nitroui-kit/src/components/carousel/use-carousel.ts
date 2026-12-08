import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import type { ActionSource, ActionStatus, ChangeStatus, Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { useValueSnapshot } from "../../core/value-store";
import type { NativeCarousel } from "../../native/media/NativeCarousel.nitro";
import { createIndexValue, type IndexValueOptions } from "./page-indicator-model";
import {
  carouselGeometry,
  initialVirtual,
  isCarouselIndex,
  nearestVirtual,
  realIndex,
  stepIndex,
  type CarouselActions,
  type CarouselAlign,
  type CarouselChangeReason,
  type CarouselGeometry,
} from "./primitive";

export type CarouselControl = IndexValueOptions & {
  count: number;
  label: string;
  loop: boolean;
  /** Seconds between automatic advances; 0 or undefined turns autoplay off. */
  autoplayInterval?: number;
  api?: Controller<CarouselActions>;
  agentId?: string;
  /** Item names for the agent's options, when the app gives `itemLabel`. */
  optionLabels?: readonly string[];
};

/**
 * Whether a carousel registers with the agent. A family that composes a carousel and exposes its
 * own paging actions (the image viewer) turns it off so the agent sees one control.
 */
export const CarouselAgentContext = createContext(true);

export type GeometryInput = {
  widths: readonly number[];
  gap: number;
  viewport: number;
  align: CarouselAlign;
  inset: number;
  loop: boolean;
};

/**
 * Selection, native synchronization, autoplay state and the agent registration of a carousel.
 * The native strip reports the repeated-strip index it settles on; this hook turns it into the
 * item index, asks the owner, and sends the strip back when the change is declined.
 */
export function useCarousel(control: CarouselControl, input: GeometryInput) {
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  const [model] = useState(() => createIndexValue(() => latest.current));
  useLayoutEffect(() => model.reconcile(), [model, control.count, control.value]);
  const local = useValueSnapshot(model.snapshot);
  const index = clampIndex(control.value ?? local, control.count);
  const settle = useSettleChange();

  const { widths, gap, viewport, align, inset, loop } = input;
  const geometry = useMemo(
    () => carouselGeometry({ widths, gap, viewport, align, inset, loop }),
    [widths, gap, viewport, align, inset, loop],
  );

  // The repeated-strip index the native strip shows or is moving to.
  const virtual = useRef(0);
  const placedGeometry = useRef<CarouselGeometry | undefined>(undefined);
  if (placedGeometry.current !== geometry) {
    placedGeometry.current = geometry;
    virtual.current = initialVirtual(geometry, model.get());
  }
  const host = useRef<NativeCarousel | null>(null);
  const direction = useRef<0 | 1 | -1>(0);
  const [reported, setReported] = useState<{ geometry: CarouselGeometry; range: [number, number] }>();
  // Until the strip reports what it shows for this layout, mount around the resting item.
  const visible: [number, number] =
    reported?.geometry === geometry ? reported.range : [virtual.current, virtual.current];
  const setVisible = (first: number, last: number) => {
    const current = placedGeometry.current;
    if (!current) return;
    setReported((previous) =>
      previous?.geometry === current && previous.range[0] === first && previous.range[1] === last
        ? previous
        : { geometry: current, range: [first, last] },
    );
  };
  const animate = useRef(false);

  const move = (target: number, animated: boolean) => {
    virtual.current = target;
    host.current?.scrollToIndex(target, animated);
  };

  // A change before the first layout has nothing to move; the layout then places the strip on it.
  const landing = useRef(false);
  // Follow the selected index when the owner, the controller or the agent changed it.
  useLayoutEffect(() => {
    const current = virtual.current;
    if (geometry.count === 0) {
      if (animate.current) landing.current = true;
      return;
    }
    if (realIndex(current, geometry.count) === index) {
      // Land without motion so the strip still reports the settle.
      if (landing.current) move(current, false);
      landing.current = false;
      return;
    }
    landing.current = false;
    const target = nearestVirtual(geometry, current, index, direction.current);
    direction.current = 0;
    move(target, animate.current);
  }, [index, geometry]);
  useLayoutEffect(() => {
    animate.current = true;
  }, []);

  const [playing, setPlaying] = useState(true);
  const controller = useMemo<CarouselActions>(() => {
    const select = (target: number, source: ActionSource, reason: CarouselChangeReason): ChangeStatus =>
      model.change(target, source, reason);
    const step = (delta: 1 | -1, source: ActionSource): ChangeStatus => {
      const { count, loop: loops } = latest.current;
      const target = stepIndex(model.get(), delta, count, loops);
      if (target === undefined) return "unavailable";
      direction.current = delta;
      const status = select(target, source, "command");
      if (status !== "accepted" && status !== "requested") direction.current = 0;
      return status;
    };
    const toggle = (next: boolean): ActionStatus => {
      if (!latest.current.autoplayInterval) return "unavailable";
      setPlaying(next);
      return "accepted";
    };
    return {
      select: (target, source = "api") => select(target, source, "command"),
      next: (source = "api") => step(1, source),
      previous: (source = "api") => step(-1, source),
      play: () => toggle(true),
      pause: () => toggle(false),
    };
  }, [model]);
  useLayoutEffect(() => control.api?.attach(controller), [control.api, controller]);

  /** The native strip moved to `target` by touch, autoplay or assistive technology. */
  const nativeIndexChange = (target: number, reason: CarouselChangeReason) => {
    const count = latest.current.count;
    if (count === 0) return;
    const previous = virtual.current;
    const next = realIndex(target, count);
    virtual.current = target;
    const status = model.change(next, "user", reason);
    if (status === "accepted") return;
    if (status === "requested") {
      void settle(status, next, model.get).then((result) => {
        if (result !== "accepted" && virtual.current === target) move(previous, true);
      });
      return;
    }
    // Refused or disabled: return to the item the owner still selects.
    move(previous, true);
  };

  /** Select from the linked page indicator: a dot tap or an assistive adjustment. */
  const selectFromIndicator = (target: number) => model.change(target, "user", "indicator");

  const agentActions = useMemo(() => {
    const stepAction = (delta: 1 | -1) =>
      action(noArgs, (_, source) => {
        const { count, loop: loops } = latest.current;
        const target = stepIndex(model.get(), delta, count, loops);
        const status = delta > 0 ? controller.next(source) : controller.previous(source);
        return settle(status, target, model.get);
      });
    return {
      select: action(isCarouselIndex, (target, source) => settle(controller.select(target, source), target, model.get)),
      next: stepAction(1),
      previous: stepAction(-1),
      play: action(noArgs, () => controller.play()),
      pause: action(noArgs, () => controller.pause()),
    };
  }, [controller, settle, model]);

  useAgentControl(control.agentId, {
    component: "Carousel",
    role: "group",
    get name() {
      return latest.current.label;
    },
    get value() {
      return model.get();
    },
    get range() {
      return { min: 0, max: Math.max(latest.current.count - 1, 0), step: 1 };
    },
    get state() {
      return { disabled: latest.current.disabled ?? false };
    },
    get options() {
      return latest.current.optionLabels?.map((name, key) => ({ key: String(key), name }));
    },
    actions: control.disabled ? undefined : agentActions,
  }, { discoverable: useContext(CarouselAgentContext) });

  return {
    index,
    geometry,
    virtual,
    host,
    visible,
    setVisible,
    playing,
    controller,
    nativeIndexChange,
    selectFromIndicator,
  };
}

function clampIndex(index: number, count: number) {
  if (count <= 0) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), count - 1);
}
