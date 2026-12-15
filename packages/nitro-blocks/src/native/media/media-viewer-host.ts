import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { View } from "nitro-ui-renderer/hybrids";
import { NativeMediaViewer, type ViewerDismissReason } from "./NativeMediaViewer.nitro";

export type MediaViewerHostProps = SharedViewProps & {
  sourceView?: View;
  scrimColor: number;
  dark: boolean;
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  accessibilityText: string;
  currentImageStatus: string;
  onDismissRequest?: (reason: ViewerDismissReason) => void;
  onPresented?: () => void;
  onDismissed?: () => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitMediaViewer: { view: NativeMediaViewer; props: MediaViewerHostProps };
  }
}

export const MediaViewerHost = registerView("KitMediaViewer", () => new NativeMediaViewer(), {
  ...viewPropsSetters,
  sourceView: (view, value) => {
    view.sourceView = value;
  },
  scrimColor: (view, value) => {
    view.scrimColor = value;
  },
  dark: (view, value) => {
    view.dark = value;
  },
  reducedMotion: (view, value) => {
    view.reducedMotion = value;
  },
  springDuration: (view, value) => {
    view.springDuration = value;
  },
  springDamping: (view, value) => {
    view.springDamping = value;
  },
  accessibilityText: (view, value) => {
    view.accessibilityText = value;
  },
  currentImageStatus: (view, value) => {
    view.currentImageStatus = value;
  },
  onDismissRequest: (view, handler) => {
    view.onDismissRequest = handler;
  },
  onPresented: (view, handler) => {
    view.onPresented = handler;
  },
  onDismissed: (view, handler) => {
    view.onDismissed = handler;
  },
});
