import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeScrollEdges, type ScrollKeyboardDismiss } from "./NativeScrollEdges.nitro";
import { NativeStickyOffset } from "./NativeStickyOffset.nitro";

export type { NativeScrollEdges, NativeStickyOffset, ScrollKeyboardDismiss };

export type ScrollEdgesHostProps = SharedViewProps & {
  startThreshold?: number;
  endThreshold?: number;
  inverted?: boolean;
  keyboardDismiss?: ScrollKeyboardDismiss;
  onEdgesChange?: (nearStart: boolean, nearEnd: boolean) => void;
};

export type StickyOffsetHostProps = SharedViewProps & { enabled?: boolean };

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitScrollEdges: { view: NativeScrollEdges; props: ScrollEdgesHostProps };
    KitStickyOffset: { view: NativeStickyOffset; props: StickyOffsetHostProps };
  }
}

/** Wraps one `List`: edge crossings, inversion, keyboard dismissal and `scrollToStart` through a ref. */
export const ScrollEdgesHost = registerView("KitScrollEdges", () => new NativeScrollEdges(), {
  ...viewPropsSetters,
  startThreshold: (view, value) => {
    view.startThreshold = value ?? 48;
  },
  endThreshold: (view, value) => {
    view.endThreshold = value ?? 240;
  },
  inverted: (view, value) => {
    view.inverted = value ?? false;
  },
  keyboardDismiss: (view, value) => {
    view.keyboardDismiss = value ?? "none";
  },
  onEdgesChange: (view, handler) => {
    view.onEdgesChange = handler;
  },
});

/** Keeps its content at the leading edge of the horizontal scroll view around it. */
export const StickyOffsetHost = registerView("KitStickyOffset", () => new NativeStickyOffset(), {
  ...viewPropsSetters,
  enabled: (view, value) => {
    view.enabled = value ?? true;
  },
});
