import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeMenu, type MenuNode } from "./NativeMenu.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  name: string;
  cancelLabel: string;
  contextTrigger: boolean;
  disabled: boolean;
  dark: boolean;
  textColor?: number;
  fontSize: number;
  fontAsset?: string;
  fontWeight?: string;
  onIntrinsicSizeChange(): void;
  nodes: MenuNode[];
  animatePresentation: boolean;
  onShow(): void;
  onDismiss(): void;
  onPressItem(id: string): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitMenu: { view: NativeMenu; props: HostProps };
  }
}

export const MenuHost = registerView("KitMenu", () => new NativeMenu(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  name: (view, value) => {
    view.name = value;
  },
  cancelLabel: (view, value) => {
    view.cancelLabel = value;
  },
  contextTrigger: (view, value) => {
    view.contextTrigger = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  dark: (view, value) => {
    view.dark = value;
  },
  textColor: (view, value) => {
    view.textColor = value;
  },
  onIntrinsicSizeChange: (view, value) => {
    view.onIntrinsicSizeChange = value;
  },
  fontAsset: (view, value) => { view.fontAsset = value; },
  fontWeight: (view, value) => { view.fontWeight = value; },
  fontSize: (view, value) => {
    view.fontSize = value;
  },
  nodes: (view, value) => { view.nodes = value; },
  animatePresentation: (view, value) => { view.animatePresentation = value; },
  onShow: (view, value) => {
    view.onShow = value;
  },
  onDismiss: (view, value) => {
    view.onDismiss = value;
  },
  onPressItem: (view, value) => {
    view.onPressItem = value;
  },
});
