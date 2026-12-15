import { createContext } from "react";
import { createParts, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { textStyle } from "../../theme";
import { resolveToastIntent, toastPrimitive, type ToastPlacement, type ToastRecord, type ToastSize, type ToastState, type ToastVariant, type Toaster } from "./primitive";

export type ToastPart = (typeof toastPrimitive.parts)[number];
export type ToastStyles = PartStyles<ToastPart, ToastVariant, ToastSize, ToastState>;

/** What the region needs from a drawn item to slide it when its neighbours come and go. */
export type ToastSlot = {
  /** The item's laid-out top edge, without the translation that animates it. */
  top(): number;
  /** Jump by `offset` points from where the item is on screen, then spring back to its slot. */
  shift(offset: number): void;
};

type RegionContextValue = {
  toaster: Toaster;
  dismissLabel: string;
  styles?: ToastStyles;
  count: number;
  hasError: boolean;
  placement: ToastPlacement;
  track(id: string, slot: ToastSlot): () => void;
};

type ItemInstance = {
  style: PartStyleResolver<ToastPart>;
  toaster: Toaster;
  toast: ToastRecord;
  dismissLabel: string;
  leaving: boolean;
};

export const RegionContext = createContext<RegionContextValue | undefined>(undefined);
/** True while a removed toast fades out: no actions, focus or agent control. */
export const LeavingContext = createContext(false);
export const parts = createParts<ToastPart, ItemInstance>("Toast");

export const symbols = {
  default: "info.circle.fill",
  accent: "sparkle",
  success: "checkmark.circle.fill",
  warning: "exclamationmark.triangle.fill",
  danger: "exclamationmark.octagon.fill",
} as const;

export const defaults: ToastStyles = {
  region: ({ tokens: { spacing } }) => ({
    layout: { position: "absolute", left: spacing.gutter, right: spacing.gutter, gap: spacing.sm },
  }),
  item: ({ tokens: { colors, radius, spacing } }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: spacing.md,
      paddingRight: spacing.xxs,
      paddingVertical: spacing.xs,
      gap: spacing.sm,
    },
    style: { cornerRadius: radius.card, cornerCurve: "continuous", borderColor: colors.border },
  }),
  icon: ({ tokens: { colors }, variant }) => {
    const intent = resolveToastIntent(variant);
    return { text: { color: colors[intent === "default" ? "muted" : intent] } };
  },
  message: ({ tokens }) => ({
    layout: { flex: 1, paddingVertical: tokens.spacing.sm },
    text: { ...textStyle(tokens, "callout", tokens.colors.overlayForeground), fontWeight: "semibold" },
  }),
  action: ({ tokens }) => ({
    layout: {
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: tokens.spacing.xs,
      alignItems: "center",
      justifyContent: "center",
    },
    text: { ...textStyle(tokens, "subheadline", tokens.colors.link), fontWeight: "bold" },
  }),
  dismiss: ({ tokens }) => ({
    layout: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
    text: textStyle(tokens, "headline", tokens.colors.muted),
  }),
};

export function useToastPart(props: PartProps<ToastPart>, defaultPart: ToastPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}
