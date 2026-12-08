import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Application, View, ViewControllerContext, type Animator, type ViewRef } from "nitro-ui-renderer";
import { useStableCallback } from "../../core";
import { withBoxShadow } from "../../native/layout/box-shadow";
import type { PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { indicatorFrame, indicatorMove, sameFrame, type Frame, type TabsSize, type TabsVariant } from "./primitive";
import { tabsMetrics, type TabsPart } from "./styles";

/** The part of a native tab view the indicator reads: its frame in the tab row. */
export type TabView = { getFrame(): Frame };

const unplaced = { position: "absolute", left: 0, top: 0, width: 0, height: 0 } as const;
const emptyFrame = { x: 0, y: 0, width: 0, height: 0 } as const;

/**
 * The selected-tab marker. It measures the selected tab after layout and moves there with one
 * retained native spring (no JavaScript per frame). A new selection during the spring stops it
 * where it is on screen and springs from there, so A→B→C ends under C without two animators
 * writing the same frame. Between tabs of the same size it only translates; a new size moves the
 * frame, which React then keeps so later layout passes do not undo it. Reduced motion, even when
 * it turns on mid-move, places the marker at once.
 */
export function TabIndicator({
  instance,
}: {
  instance: {
    style: PartStyleResolver<TabsPart>;
    variant: TabsVariant;
    size: TabsSize;
    value: string;
    tabs: Map<string, TabView>;
    tabViewListeners: Set<() => void>;
  };
}) {
  const { tokens, reducedMotion } = useTheme();
  const ref = useRef<ViewRef>(null);
  /** Where the marker ends up. */
  const shown = useRef<Frame | undefined>(undefined);
  /** The laid-out frame; a translation carries the marker from here to `shown`. */
  const anchor = useRef<Frame | undefined>(undefined);
  const running = useRef<Animator | undefined>(undefined);
  const [frame, setFrame] = useState<Frame>();
  const { variant, size, value, tabs, tabViewListeners } = instance;

  /** Stop a running spring where it is on screen. */
  const stop = () => {
    running.current?.stopAnimation(true);
    running.current = undefined;
  };

  /**
   * Stop the spring and keep the marker where it is, expressed as the laid-out frame plus a
   * translation. A frame move stopped mid-way leaves the view off its frame; put it back on the
   * frame and carry the visible offset in the translation instead.
   */
  const hold = (view: ViewRef) => {
    stop();
    const from = anchor.current;
    if (!from) return;
    const current = view.getFrame();
    if (sameFrame(current, from)) return;
    const visible = current.x + view.translation.x;
    view.setFrame(from);
    view.setTranslation(visible - from.x, 0, 0);
  };

  const sync = useStableCallback((animate: boolean) => {
    const tab = tabs.get(value);
    const view = ref.current;
    if (!view) return;
    if (!tab) {
      if (shown.current !== undefined) {
        stop();
        shown.current = undefined;
        anchor.current = undefined;
        view.setTranslation(0, 0, 0);
        view.setFrame(emptyFrame);
        setFrame(undefined);
      }
      return;
    }
    const target = indicatorFrame(variant, tab.getFrame(), {
      inset: tokens.spacing.xxs,
      line: 2,
      padding: tabsMetrics[size].padding,
    });
    if (sameFrame(shown.current, target)) return;
    const moving = animate && shown.current !== undefined && !reducedMotion;
    shown.current = target;
    hold(view);
    const spring = (change: () => void) => {
      if (!moving) return change();
      const { duration, dampingRatio } = tokens.motion.spring.snappy;
      const animator = view.animateSpring(duration, dampingRatio, change);
      running.current = animator;
      animator.startAnimation();
    };

    const move = indicatorMove(anchor.current, target);
    if (move.kind === "translate") {
      spring(() => view.setTranslation(move.x, 0, 0));
      return;
    }
    // A new size: fold the visible translation into the frame, then move the frame.
    const from = anchor.current;
    const offset = view.translation.x;
    if (from && offset !== 0) {
      view.setTranslation(0, 0, 0);
      view.setFrame({ ...from, x: from.x + offset });
    }
    anchor.current = target;
    spring(() => view.setFrame(target));
    // React keeps the same frame in layout, so a later layout pass does not undo the move.
    setFrame(target);
  });

  // Reduced motion turning on mid-move puts the marker where it is going.
  useLayoutEffect(() => {
    const view = ref.current;
    if (!reducedMotion || !running.current || !view) return;
    stop();
    const target = shown.current;
    const from = anchor.current;
    if (!target || !from) return;
    // The end state: the laid-out frame, translated onto the selected tab.
    view.setFrame(from);
    view.setTranslation(target.x - from.x, 0, 0);
  }, [reducedMotion]);

  useLayoutEffect(() => stop, []);

  // The renderer has sized the tabs, but later siblings attach their refs during this commit.
  useLayoutEffect(() => {
    let active = true;
    let queued = false;
    const schedule = () => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (active) sync(true);
      });
    };
    schedule();
    tabViewListeners.add(schedule);
    return () => {
      active = false;
      tabViewListeners.delete(schedule);
    };
  });

  // A rotation or window resize lays the tabs out again without a React render.
  const controller = useContext(ViewControllerContext);
  useEffect(() => {
    if (!controller) return;
    const subscription = controller.addOnSizeChangedListener(() => {
      queueMicrotask(() => sync(false));
    });
    return () => subscription.remove();
  }, [controller, sync]);

  const { style } = instance.style("indicator");
  const shadow = variant === "pill" && tokens.shadow.surface.length > 0 ? tokens.shadow.surface : undefined;
  const viewStyle = useMemo(
    () => withBoxShadow(style, Application.supportsShadows, shadow),
    [style, shadow],
  );
  const layout = useMemo(
    () =>
      frame === undefined
        ? unplaced
        : { position: "absolute", left: frame.x, top: frame.y, width: frame.width, height: frame.height } as const,
    [frame],
  );
  return <View ref={ref} layout={layout} style={viewStyle} isUserInteractionEnabled={false} />;
}
