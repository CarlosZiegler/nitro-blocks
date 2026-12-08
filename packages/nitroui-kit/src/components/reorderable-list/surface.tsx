import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimationCurve, Application, View, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { useValueSnapshot } from "../../core/value-store";
import { impact, selectionChanged } from "../../native/actions/haptics";
import type { DragPhase, NativeDragSource } from "../../native/reorder/drag-source-host";
import { withBoxShadow } from "../../native/layout/box-shadow";
import { ScrollBridgeHost, type NativeScrollBridge } from "../../native/reorder/scroll-bridge-host";
import type { PartStyleResolver } from "../../parts";
import type { ResolvedThemeTokens } from "../../theme";
import type { ReorderSurfaceApi } from "./context";
import {
  dropIndicatorFrame,
  edgeVelocity,
  gridDropTarget,
  isRightToLeft,
  listDropTarget,
  type Frame,
  type Point,
} from "./geometry";
import { reorderNeighbors, type ReorderModel, type ReorderTarget } from "./primitive";
import { reorderableListMetrics, type ReorderableListPart } from "./styles";

type Drag = {
  key: string;
  source: NativeDragSource | null;
  /** Finger offset inside the item when it lifted. */
  grab: Point;
  finger: Point;
  /** The surface's origin in window points; the overlay draws in surface coordinates. */
  origin: Point;
  velocity: number;
  rightToLeft: boolean;
  /** The indicator's last position, or undefined while it is hidden. */
  indicator: Frame | undefined;
  targetSignature: string;
};

const intersects = (a: Frame, b: Frame) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A drop that would leave the item where it is shows no indicator. */
function leavesInPlace(order: readonly string[], key: string, target: ReorderTarget | undefined) {
  if (target === undefined) return true;
  const reach = reorderNeighbors(order, key);
  if (typeof target !== "object") return target === "start" ? !reach.start : !reach.end;
  if ("before" in target) return order[order.indexOf(key) + 1] === target.before;
  return order[order.indexOf(key) - 1] === target.after;
}

export type ReorderSurfaceProps = Pick<SharedViewProps, "layout"> & {
  model: ReorderModel;
  axis: "vertical" | "grid";
  tokens: ResolvedThemeTokens;
  style: PartStyleResolver<ReorderableListPart>;
  reducedMotion: boolean;
  /** The dragged item as it floats under the finger. */
  renderPreview(key: string): ReactNode;
  indicator: ReactNode;
  /** Called once when a person lifts an item, e.g. to enter a grid's edit mode. */
  onLift?: (key: string) => void;
  /** Bridge scroll changes, e.g. a grid's visible range. Called with or without a drag. */
  onScroll?: () => void;
  /** The bridge's ref, when the caller measures the scroll view too (a grid's columns). */
  bridgeRef?: RefObject<NativeScrollBridge | null>;
  /**
   * The list and the overlay. Render both inside the parts provider, so the floating preview can
   * use the same parts as the items; the overlay positions itself absolutely in the surface.
   */
  children: (api: ReorderSurfaceApi, overlay: ReactNode) => ReactNode;
};

/**
 * The drag layer shared by reorderable lists and grids. Native drag sources report the finger;
 * this layer floats a preview of the item above the list, measures the mounted items to find the
 * drop target, draws the indicator and scrolls the list near its edges. The model decides.
 */
export function ReorderSurface({
  model,
  axis,
  tokens,
  style,
  reducedMotion,
  renderPreview,
  indicator,
  onLift,
  onScroll,
  bridgeRef: externalBridge,
  layout,
  children,
}: ReorderSurfaceProps) {
  const ownBridge = useRef<NativeScrollBridge>(null);
  const bridgeRef = externalBridge ?? ownBridge;
  const previewRef = useRef<ViewRef>(null);
  const indicatorRef = useRef<ViewRef>(null);
  const views = useRef(new Map<string, ViewRef>()).current;
  const active = useRef<Drag | undefined>(undefined);
  const [preview, setPreview] = useState<{ key: string; width: number; height: number }>();
  const [indicatorSize, setIndicatorSize] = useState<{ width: number; height: number }>();
  const settings = useRef({ axis, reducedMotion, onLift, onScroll });
  useLayoutEffect(() => {
    settings.current = { axis, reducedMotion, onLift, onScroll };
  });

  const api = useMemo(() => {
    const setVelocity = (drag: Drag, velocity: number) => {
      if (drag.velocity === velocity) return;
      drag.velocity = velocity;
      const bridge = bridgeRef.current;
      if (bridge) bridge.autoScrollVelocity = velocity;
    };

    const measure = () => {
      const viewport = bridgeRef.current?.getFrameInWindow();
      const frames = new Map<string, Frame>();
      for (const [key, view] of views) {
        const frame = view.getFrameInWindow();
        // Recycled cells waiting for reuse keep their last record; only visible ones count.
        if (!viewport || intersects(frame, viewport)) frames.set(key, frame);
      }
      return { viewport, frames };
    };

    const placeIndicator = (drag: Drag, frame: Frame | undefined, animate: boolean) => {
      const previous = drag.indicator;
      drag.indicator = frame;
      if (!frame) {
        setIndicatorSize(undefined);
        return;
      }
      setIndicatorSize((size) =>
        size && size.width === frame.width && size.height === frame.height ? size : { width: frame.width, height: frame.height },
      );
      const view = indicatorRef.current;
      if (!view) return;
      const x = frame.x - drag.origin.x;
      const y = frame.y - drag.origin.y;
      if (animate && previous && !settings.current.reducedMotion) {
        view.animate(tokens.motion.duration.fast, AnimationCurve.EaseOut, () => view.setTranslation(x, y, 0));
      } else {
        view.setTranslation(x, y, 0);
      }
    };

    const update = () => {
      const drag = active.current;
      if (!drag) return;
      previewRef.current?.setTranslation(
        drag.finger.x - drag.grab.x - drag.origin.x,
        drag.finger.y - drag.grab.y - drag.origin.y,
        0,
      );
      const { viewport, frames } = measure();
      const order = model.order();
      const grid = settings.current.axis === "grid";
      const target = grid
        ? gridDropTarget(drag.key, drag.finger, frames, drag.rightToLeft)
        : listDropTarget(order, drag.key, drag.finger.y, frames);
      model.retarget(target);
      const signature = JSON.stringify(target ?? null);
      const changed = signature !== drag.targetSignature;
      drag.targetSignature = signature;
      const frame =
        target && !leavesInPlace(order, drag.key, target)
          ? dropIndicatorFrame(target, frames, grid ? "grid" : "vertical", reorderableListMetrics.indicator, drag.rightToLeft)
          : undefined;
      placeIndicator(drag, frame, changed);
      const { edgeZone, edgeSpeed } = reorderableListMetrics;
      setVelocity(drag, viewport ? edgeVelocity(drag.finger.y, viewport, edgeZone, edgeSpeed) : 0);
    };

    const release = () => {
      const drag = active.current;
      active.current = undefined;
      if (drag) setVelocity(drag, 0);
      setPreview(undefined);
      setIndicatorSize(undefined);
      return drag;
    };

    const surface: ReorderSurfaceApi = {
      register(key, view) {
        views.set(key, view);
        return () => {
          // A recycled cell may already show this record elsewhere; only remove our own view.
          if (views.get(key) === view) views.delete(key);
        };
      },
      drag(key, source, phase, x, y) {
        if (phase === "began") {
          if (active.current || model.begin(key, "user") !== "accepted") {
            source?.cancelDrag();
            return;
          }
          const frame = views.get(key)?.getFrameInWindow();
          const origin = bridgeRef.current?.getFrameInWindow();
          if (!frame || !origin) {
            model.cancel("user");
            source?.cancelDrag();
            return;
          }
          const { frames } = measure();
          active.current = {
            key,
            source,
            grab: { x: x - frame.x, y: y - frame.y },
            finger: { x, y },
            origin: { x: origin.x, y: origin.y },
            velocity: 0,
            rightToLeft: settings.current.axis === "grid" && isRightToLeft(model.order(), frames),
            indicator: undefined,
            targetSignature: "",
          };
          impact("medium");
          settings.current.onLift?.(key);
          setPreview({ key, width: frame.width, height: frame.height });
          update();
          return;
        }
        // Later phases belong to the source that started the drag, even if its recycled cell now
        // shows another record. A refused start from another source (a row under a lifted handle)
        // reports its own cancel, which must not end this drag.
        const drag = active.current;
        if (!drag || drag.source !== source) return;
        if (phase === "moved") {
          drag.finger = { x, y };
          update();
          return;
        }
        release();
        if (phase === "ended") {
          drag.finger = { x, y };
          const status = model.drop("user");
          if (status === "accepted" || status === "requested") selectionChanged();
        } else {
          model.cancel("user");
        }
      },
    };
    return { surface, update, release };
  }, [model, views, tokens, bridgeRef]);

  // The preview and the indicator mount after the render that a lift or a new target asks for.
  useLayoutEffect(() => {
    if (preview) api.update();
  }, [preview, api]);
  useLayoutEffect(() => {
    const drag = active.current;
    const view = indicatorRef.current;
    if (drag?.indicator && view) view.setTranslation(drag.indicator.x - drag.origin.x, drag.indicator.y - drag.origin.y, 0);
  }, [indicatorSize]);

  // A cancel from the controller or the agent, or a removed item, ends the session first.
  const session = useValueSnapshot(model.session);
  useLayoutEffect(() => {
    if (session || !active.current) return;
    const drag = api.release();
    drag?.source?.cancelDrag();
  }, [session, api]);
  useEffect(
    () => () => {
      const drag = api.release();
      if (drag) model.cancel("user");
    },
    [api, model],
  );

  const onBridgeScroll = useMemo(
    () => () => {
      api.update();
      settings.current.onScroll?.();
    },
    [api],
  );

  const previewStyle = style("preview");
  const overlay = (
    <>
      {indicatorSize ? (
        <View
          ref={indicatorRef}
          isUserInteractionEnabled={false}
          layout={{ position: "absolute", left: 0, top: 0, width: indicatorSize.width, height: indicatorSize.height }}
        >
          {indicator}
        </View>
      ) : null}
      {preview ? (
        <View
          ref={previewRef}
          isUserInteractionEnabled={false}
          layout={{ position: "absolute", left: 0, top: 0, width: preview.width, height: preview.height, ...previewStyle.layout }}
          style={withBoxShadow(
            { ...previewStyle.style, ...(reducedMotion ? {} : { scale: 1.03 }) },
            Application.supportsShadows,
            tokens.shadow.overlay,
          )}
        >
          {renderPreview(preview.key)}
        </View>
      ) : null}
    </>
  );
  return (
    <ScrollBridgeHost ref={bridgeRef} layout={{ flex: 1, ...layout }} onScroll={onBridgeScroll}>
      {children(api.surface, overlay)}
    </ScrollBridgeHost>
  );
}
