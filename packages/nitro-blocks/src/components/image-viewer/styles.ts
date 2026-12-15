import type { PartStyles } from "../../parts";
import { textStyle } from "../../theme";
import type { ImageViewerState, imageViewerPrimitive } from "./primitive";

export type ImageViewerPart = (typeof imageViewerPrimitive.parts)[number];
export type ImageViewerVariant = "default";
export type ImageViewerSize = "md";
export type ImageViewerStyles = PartStyles<ImageViewerPart, ImageViewerVariant, ImageViewerSize, ImageViewerState>;

/** Height of the toolbar row; every control in it keeps a 44 pt target. */
export const imageViewerToolbarHeight = 56;

export const imageViewerStyles: ImageViewerStyles = {
  root: () => ({}),
  trigger: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.md, cornerCurve: "continuous" } }),
  // The scrim behind the images follows the theme's screen background, like the system photo viewer.
  content: ({ tokens }) => ({ style: { background: tokens.colors.background } }),
  page: () => ({ style: { background: "transparent", cornerRadius: 0 } }),
  toolbar: ({ tokens }) => ({
    layout: {
      height: imageViewerToolbarHeight,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: tokens.spacing.md,
      gap: tokens.spacing.sm,
    },
  }),
  counter: ({ tokens }) => ({ text: { ...textStyle(tokens, "headline"), textAlign: "center", numberOfLines: 1 } }),
  caption: ({ tokens }) => ({
    layout: { padding: tokens.spacing.md, marginHorizontal: tokens.spacing.md },
    style: { background: tokens.colors.overlay, cornerRadius: tokens.radius.card, cornerCurve: "continuous" },
    text: { ...textStyle(tokens, "subheadline", tokens.colors.overlayForeground), numberOfLines: 3 },
  }),
  action: () => ({}),
  status: ({ tokens }) => ({
    layout: { alignItems: "center", gap: tokens.spacing.md, padding: tokens.spacing.xl },
    text: { ...textStyle(tokens, "body", tokens.colors.muted), textAlign: "center" },
  }),
};
