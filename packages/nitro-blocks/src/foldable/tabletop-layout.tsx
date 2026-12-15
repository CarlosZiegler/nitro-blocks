import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import { View, type SharedViewProps, type StyleProps, type ViewRef } from "nitro-ui-renderer";
import { useWindowLayout } from "nitro-blocks-foldable";
import { Semantics } from "../native/semantics";
import type { NativeSemanticsView } from "../native/semantics/NativeSemanticsView.nitro";
import { useTheme } from "../theme";
import { foldSplitLayout, type FoldSplitLayout } from "./geometry";
import { usePaneMotion, type AnimatablePane } from "./pane-motion";
import { useWindowFrame } from "./use-window-frame";

export type TabletopLayoutProps = Pick<SharedViewProps, "layout"> & {
  style?: StyleProps;
  /** Points between content and controls when nothing folds. Defaults to the theme's `md` spacing. */
  spacing?: number;
  children?: ReactNode;
};

type Arrangement = { split: FoldSplitLayout | undefined; spacing: number; windowKey: string };
const TabletopContext = createContext<Arrangement | undefined>(undefined);

/**
 * A media or chart screen that uses the fold. In tabletop (Flex Mode) the content fills the upright
 * half and the controls sit on the flat half; in book posture they sit on either side of the fold.
 * Without a separating fold the content takes the free height above controls of natural height.
 */
function Root({ spacing, layout, style, children }: TabletopLayoutProps) {
  const { tokens } = useTheme();
  const windowLayout = useWindowLayout();
  const fallback = useMemo(
    () => ({ x: 0, y: 0, width: windowLayout.windowSize.width, height: windowLayout.windowSize.height }),
    [windowLayout.windowSize],
  );
  const { ref, frame } = useWindowFrame<ViewRef>(fallback, windowLayout);
  const arrangement = useMemo(() => {
    const split = foldSplitLayout(frame, windowLayout, { minPaneWidth: Number.POSITIVE_INFINITY });
    const folded = split.reason === "tabletop" || (split.reason === "fold" && windowLayout.isSeparating);
    return {
      split: folded ? split : undefined,
      spacing: spacing ?? tokens.spacing.md,
      windowKey: `${windowLayout.windowSize.width}x${windowLayout.windowSize.height}`,
    };
  }, [frame, windowLayout, spacing, tokens.spacing.md]);
  return (
    <TabletopContext.Provider value={arrangement}>
      <View ref={ref} layout={{ flex: 1, ...layout }} style={style}>
        {children}
      </View>
    </TabletopContext.Provider>
  );
}

export type TabletopSlotProps = Pick<SharedViewProps, "layout" | "style"> & {
  label?: string;
  children?: ReactNode;
};

function useSlot(which: "primary" | "secondary", { layout, style, label, children }: TabletopSlotProps) {
  const arrangement = useContext(TabletopContext);
  if (!arrangement) throw new Error("TabletopLayout parts must be rendered by TabletopLayout.Root.");
  const view = useRef<NativeSemanticsView | null>(null);
  const rect = arrangement.split?.[which];
  usePaneMotion(view as { current: AnimatablePane | null }, rect, arrangement.windowKey);
  const flow =
    which === "primary"
      ? { flex: 1, minHeight: 0 }
      : { marginTop: arrangement.spacing };
  return (
    <Semantics
      ref={view}
      label={label}
      role={label ? "group" : undefined}
      layout={
        rect
          ? { ...layout, position: "absolute", left: rect.x, top: rect.y, width: rect.width, height: rect.height }
          : { ...flow, ...layout }
      }
      style={style}
    >
      {children}
    </Semantics>
  );
}

/** The chart, video or viewfinder: the upright half in tabletop. */
function Content(props: TabletopSlotProps) {
  return useSlot("primary", props);
}

/** Playback controls, scrubbers, filters: the flat half in tabletop, where fingers rest. */
function Controls(props: TabletopSlotProps) {
  return useSlot("secondary", props);
}

/** True while a separating fold divides content and controls. */
export function useTabletopFolded(): boolean {
  return useContext(TabletopContext)?.split !== undefined;
}

export const TabletopLayout = { Root, Content, Controls };
