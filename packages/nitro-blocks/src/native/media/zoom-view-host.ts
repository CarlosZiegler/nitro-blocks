import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { Image } from "nitro-ui-renderer/hybrids";
import { NativeZoomView } from "./NativeZoomView.nitro";

export type ZoomViewHostProps = SharedViewProps & {
  image?: Image;
  maxZoom: number;
  doubleTapZoom: number;
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  accessibilityText: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  onZoomChange?: (scale: number) => void;
  onSingleTap?: () => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitZoomView: { view: NativeZoomView; props: ZoomViewHostProps };
  }
}

export const ZoomViewHost = registerView("KitZoomView", () => new NativeZoomView(), {
  ...viewPropsSetters,
  image: (view, value) => {
    view.image = value;
  },
  maxZoom: (view, value) => {
    view.maxZoom = value;
  },
  doubleTapZoom: (view, value) => {
    view.doubleTapZoom = value;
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
  zoomInLabel: (view, value) => {
    view.zoomInLabel = value;
  },
  zoomOutLabel: (view, value) => {
    view.zoomOutLabel = value;
  },
  onZoomChange: (view, handler) => {
    view.onZoomChange = handler;
  },
  onSingleTap: (view, handler) => {
    view.onSingleTap = handler;
  },
});
