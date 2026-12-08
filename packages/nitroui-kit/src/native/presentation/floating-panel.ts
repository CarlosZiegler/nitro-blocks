import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { View } from "nitro-ui-renderer/hybrids";
import { NativeFloatingPanel, type FloatingGeometry, type FloatingMotion, type FloatingSide } from "./NativeFloatingPanel.nitro";

export type { FloatingGeometry, FloatingMotion, FloatingSide } from "./NativeFloatingPanel.nitro";

type HostProps = SharedViewProps & {
  open: boolean;
  ready: boolean;
  anchor?: View;
  placement: FloatingSide;
  flip?: boolean;
  offset?: number;
  margin?: number;
  avoidKeyboard?: boolean;
  arrowSize?: number;
  fillColor?: number;
  strokeColor?: number;
  bubbleRadius?: number;
  shadow?: boolean;
  interactive?: boolean;
  dismissOnOutsidePress?: boolean;
  accessibilityHidden?: boolean;
  label?: string;
  motion: FloatingMotion;
  onGeometry(geometry: FloatingGeometry): void;
  onDismiss(reason: string): void;
  onSettled?(visible: boolean): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitFloatingPanel: { view: NativeFloatingPanel; props: HostProps };
  }
}

/** Content anchored to another view in a layer above the window. See `NativeFloatingPanel`. */
export const FloatingPanelHost = registerView("KitFloatingPanel", () => new NativeFloatingPanel(), {
  ...viewPropsSetters,
  open: (view, value) => { view.open = value; },
  ready: (view, value) => { view.ready = value; },
  anchor: (view, value) => { view.anchor = value; },
  placement: (view, value) => { view.placement = value; },
  flip: (view, value) => { view.flip = value ?? true; },
  offset: (view, value) => { view.offset = value ?? 4; },
  margin: (view, value) => { view.margin = value ?? 8; },
  avoidKeyboard: (view, value) => { view.avoidKeyboard = value ?? true; },
  arrowSize: (view, value) => { view.arrowSize = value ?? 0; },
  fillColor: (view, value) => { view.fillColor = value; },
  strokeColor: (view, value) => { view.strokeColor = value; },
  bubbleRadius: (view, value) => { view.bubbleRadius = value ?? 12; },
  shadow: (view, value) => { view.shadow = value ?? true; },
  interactive: (view, value) => { view.interactive = value ?? true; },
  dismissOnOutsidePress: (view, value) => { view.dismissOnOutsidePress = value ?? true; },
  accessibilityHidden: (view, value) => { view.accessibilityHidden = value ?? false; },
  label: (view, value) => { view.label = value; },
  motion: (view, value) => { view.motion = value; },
  onGeometry: (view, value) => { view.onGeometry = value; },
  onDismiss: (view, value) => { view.onDismiss = value; },
  onSettled: (view, value) => { view.onSettled = value; },
});

export { floatingMotion } from "./floating-motion";
