import { memo, useMemo } from "react";
import { ScrollView, ScrollViewContent, type SharedViewProps } from "nitro-ui-renderer";
import { horizontalScrollContent } from "../../native/layout/horizontal-scroll";
import { HorizontalScrollView } from "../../native/layout/horizontal-scroll-view";
import { ScrollShadowHost } from "../../native/layout/scroll-shadow-host";
import { usePartStyles, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import {
  scrollShadowPrimitive,
  type ScrollShadowOrientation,
  type ScrollShadowState,
  type ScrollShadowVisibility,
} from "./primitive";

export type ScrollShadowPart = (typeof scrollShadowPrimitive.parts)[number];
/** The fade length is a number, so the style size key is fixed. */
export type ScrollShadowSize = "md";
export type ScrollShadowStyles = PartStyles<
  ScrollShadowPart,
  ScrollShadowOrientation,
  ScrollShadowSize,
  ScrollShadowState
>;

export type ScrollShadowProps = Pick<SharedViewProps, "layout" | "children"> & {
  /** The scrolling axis. Defaults to `vertical`. */
  orientation?: ScrollShadowOrientation;
  /** Fade length in points. Defaults to 24. */
  size?: number;
  /** Defaults to `auto`: an edge fades only while content hides behind it. */
  visibility?: ScrollShadowVisibility;
  /** Shows the scroll indicator. Defaults to true. */
  showsIndicator?: boolean;
  styles?: ScrollShadowStyles;
};

const defaults: ScrollShadowStyles = {
  root: ({ variant }) => ({ layout: { flexDirection: variant === "horizontal" ? "row" : "column" } }),
  // A horizontal row keeps its natural width so the scroll view has something to scroll.
  content: ({ variant }) => ({
    layout: variant === "horizontal" ? { ...horizontalScrollContent, alignItems: "center" } : undefined,
  }),
};

/**
 * A scroll view whose edges fade while more content waits behind them. The fade is a native
 * gradient mask that follows the scroll position on the UI thread; scrolling never reaches
 * JavaScript. A vertical ScrollShadow needs a bounded height (`height`, or `flexGrow` in a
 * bounded parent); a horizontal one takes its content's height.
 */
function ScrollShadowRoot({
  orientation = "vertical",
  size = 24,
  visibility = "auto",
  showsIndicator = true,
  styles,
  layout,
  children,
}: ScrollShadowProps) {
  const { tokens } = useTheme();
  const { style } = usePartStyles(tokens, orientation, "md", { visibility, size }, defaults, styles, "scrollShadow");
  const root = style("root");
  const content = style("content");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  const horizontal = orientation === "horizontal";
  const body = (
    <ScrollViewContent layout={content.layout} style={content.style}>
      {children}
    </ScrollViewContent>
  );
  return (
    <ScrollShadowHost
      size={size}
      orientation={orientation}
      visibility={visibility}
      layout={merged}
      style={root.style}
    >
      {horizontal ? (
        <HorizontalScrollView showsIndicator={showsIndicator}>{body}</HorizontalScrollView>
      ) : (
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={showsIndicator}
          showsHorizontalScrollIndicator={false}
        >
          {body}
        </ScrollView>
      )}
    </ScrollShadowHost>
  );
}

const MemoScrollShadow = memo(ScrollShadowRoot);

/** `ScrollShadow.Root` is the same component. */
export const ScrollShadow = Object.assign(MemoScrollShadow, { Root: MemoScrollShadow });
