import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeDrawer, type DrawerMode, type DrawerMotion, type DrawerSide } from "./NativeDrawer.nitro";
import { NativeDrawerPanel } from "./NativeDrawerPanel.nitro";

type HostProps = SharedViewProps & {
  open: boolean;
  mode: DrawerMode;
  side: DrawerSide;
  swipeToOpen: boolean;
  edgeWidth: number;
  swipeToClose: boolean;
  scrimColor?: number;
  dismissOnScrimPress: boolean;
  label: string;
  motion: DrawerMotion;
  revision: number;
  onOpenRequest(open: boolean, reason: string): void;
  onEdge(right: boolean): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitDrawer: { view: NativeDrawer; props: HostProps };
    KitDrawerPanel: { view: NativeDrawerPanel; props: SharedViewProps };
  }
}

/** The screen with a side panel. See `NativeDrawer`. */
export const DrawerHost = registerView("KitDrawer", () => new NativeDrawer(), {
  ...viewPropsSetters,
  open: (view, value) => { view.open = value; },
  mode: (view, value) => { view.mode = value; },
  side: (view, value) => { view.side = value; },
  swipeToOpen: (view, value) => { view.swipeToOpen = value; },
  edgeWidth: (view, value) => { view.edgeWidth = value; },
  swipeToClose: (view, value) => { view.swipeToClose = value; },
  scrimColor: (view, value) => { view.scrimColor = value; },
  dismissOnScrimPress: (view, value) => { view.dismissOnScrimPress = value; },
  label: (view, value) => { view.label = value; },
  motion: (view, value) => { view.motion = value; },
  revision: (view, value) => { view.revision = value; },
  onOpenRequest: (view, value) => { view.onOpenRequest = value; },
  onEdge: (view, value) => { view.onEdge = value; },
});

/** The drawer's panel container. */
export const DrawerPanelHost = registerView("KitDrawerPanel", () => new NativeDrawerPanel(), {
  ...viewPropsSetters,
});
