import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { View, type SharedViewProps, type StyleProps, type ViewRef } from "nitro-ui-renderer";
import { useWindowLayout, type WindowLayout } from "nitro-blocks-foldable";
import { useStableCallback } from "../core";
import { Semantics } from "../native/semantics";
import type { NativeSemanticsView } from "../native/semantics/NativeSemanticsView.nitro";
import { foldSplitLayout, type FoldSplitLayout, type FoldSplitOptions } from "./geometry";
import { usePaneMotion, type AnimatablePane } from "./pane-motion";
import { useWindowFrame } from "./use-window-frame";

/** Why the split changed: the fold moved or changed state (same window size), or the window resized. */
export type FoldSplitChangeReason = "posture" | "resize";
export type FoldSplitChangeDetails = { reason: FoldSplitChangeReason };

export type FoldAwareSplitProps = FoldSplitOptions &
  Pick<SharedViewProps, "layout"> & {
    style?: StyleProps;
    /** Called after the arrangement changes (mode or reason), e.g. to move focus to the shown pane. */
    onSplitChange?: (split: FoldSplitLayout, details: FoldSplitChangeDetails) => void;
    children?: ReactNode;
  };

type SplitScope = { split: FoldSplitLayout; windowKey: string; container: { width: number; height: number } };
const SplitContext = createContext<SplitScope | undefined>(undefined);

const windowKeyOf = (layout: WindowLayout) => `${layout.windowSize.width}x${layout.windowSize.height}`;

/**
 * Two panes that follow the fold. Book posture and a flat foldable divide at the fold; tabletop
 * stacks the panes above and below it; a wide window without a fold uses `ratio`; a compact window
 * shows one pane (`compactPane`). Both panes stay mounted, so their state survives every change.
 */
function Root({
  ratio,
  minPaneWidth,
  compactPane,
  tabletop,
  foldGutter,
  onSplitChange,
  layout,
  style,
  children,
}: FoldAwareSplitProps) {
  const windowLayout = useWindowLayout();
  const fallback = useMemo(
    () => ({ x: 0, y: 0, width: windowLayout.windowSize.width, height: windowLayout.windowSize.height }),
    [windowLayout.windowSize],
  );
  const { ref, frame } = useWindowFrame<ViewRef>(fallback, windowLayout);
  const split = useMemo(
    () => foldSplitLayout(frame, windowLayout, { ratio, minPaneWidth, compactPane, tabletop, foldGutter }),
    [frame, windowLayout, ratio, minPaneWidth, compactPane, tabletop, foldGutter],
  );
  const windowKey = windowKeyOf(windowLayout);
  const scope = useMemo(
    () => ({ split, windowKey, container: { width: frame.width, height: frame.height } }),
    [split, windowKey, frame.width, frame.height],
  );

  const notify = useStableCallback((next: FoldSplitLayout, details: FoldSplitChangeDetails) => onSplitChange?.(next, details));
  const shown = useRef<{ mode: string; reason: string; windowKey: string } | undefined>(undefined);
  useEffect(() => {
    const last = shown.current;
    shown.current = { mode: split.mode, reason: split.reason, windowKey };
    if (!last || (last.mode === split.mode && last.reason === split.reason)) return;
    notify(split, { reason: last.windowKey === windowKey ? "posture" : "resize" });
  }, [split, windowKey, notify]);

  return (
    <SplitContext.Provider value={scope}>
      <View ref={ref} layout={{ flex: 1, ...layout }} style={style}>
        {children}
      </View>
    </SplitContext.Provider>
  );
}

export type FoldAwareSplitPaneProps = Pick<SharedViewProps, "layout" | "style"> & {
  /** Spoken name of the pane's group, e.g. "Messages". Leave it out when the content names itself. */
  label?: string;
  children?: ReactNode;
};

function usePane(which: "primary" | "secondary", { layout, style, label, children }: FoldAwareSplitPaneProps) {
  const scope = useContext(SplitContext);
  if (!scope) throw new Error("FoldAwareSplit panes must be rendered by FoldAwareSplit.Root.");
  const { split, windowKey, container } = scope;
  const hidden = which === "primary" ? split.primaryHidden : split.secondaryHidden;
  // A hidden pane keeps the container's size, so its content keeps its layout and state.
  const rect = hidden ? { x: 0, y: 0, width: container.width, height: container.height } : split[which];
  const view = useRef<NativeSemanticsView | null>(null);
  usePaneMotion(view as { current: AnimatablePane | null }, rect, windowKey);
  return (
    <Semantics
      ref={view}
      label={label}
      role={label ? "group" : undefined}
      accessibilityHidden={hidden}
      isUserInteractionEnabled={!hidden}
      layout={{
        overflow: "hidden",
        ...layout,
        position: "absolute",
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
      }}
      style={{ ...style, opacity: hidden ? 0 : (style?.opacity ?? 1) }}
    >
      {children}
    </Semantics>
  );
}

/** The leading pane in book posture, the upper one in tabletop, the one a compact window shows first. */
function Primary(props: FoldAwareSplitPaneProps) {
  return usePane("primary", props);
}

/** The trailing pane in book posture and the lower, flat half in tabletop, where controls belong. */
function Secondary(props: FoldAwareSplitPaneProps) {
  return usePane("secondary", props);
}

/** Reads the current arrangement inside `FoldAwareSplit.Root`, e.g. to show a back button only when collapsed. */
export function useFoldSplit(): FoldSplitLayout {
  const scope = useContext(SplitContext);
  if (!scope) throw new Error("useFoldSplit must be called inside FoldAwareSplit.Root.");
  return scope.split;
}

export const FoldAwareSplit = { Root, Primary, Secondary };
