import { createElement, type ComponentProps } from "react";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { View } from "nitro-ui-renderer/hybrids";
import { useOverlayRegion, type OverlayInsets } from "../../native/presentation/overlay-region";
import {
  NativeDialog,
  type DialogChoice,
  type DialogPresentation,
  type DismissReason,
  type PopoverArrow,
  type PresentationMotion,
  type ScrimMaterial,
  type ScrimStyle,
} from "./NativeDialog.nitro";

type HostProps = SharedViewProps & {
  open: boolean;
  custom: boolean;
  presentationMode?: DialogPresentation;
  arrow?: PopoverArrow;
  glass?: boolean;
  overlayColor?: number;
  backdropColor?: number;
  scrim?: ScrimStyle;
  scrimColor?: number;
  scrimMaterial?: ScrimMaterial;
  scrimIntensity?: number;
  dismissOnScrimPress?: boolean;
  motion?: PresentationMotion;
  title: string;
  message?: string;
  cancelLabel: string;
  choices: DialogChoice[];
  dark: boolean;
  animatePresentation: boolean;
  returnFocus?: View;
  placementInsets?: OverlayInsets;
  onChoice(id: string): void;
  onCancel(reason: DismissReason): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitDialog: { view: NativeDialog; props: HostProps };
  }
}

const NativeDialogHost = registerView("KitDialog", () => new NativeDialog(), {
  ...viewPropsSetters,
  open: (view, value) => {
    view.open = value;
  },
  custom: (view, value) => {
    view.custom = value;
  },
  presentationMode: (view, value) => { view.presentationMode = value ?? "dialog"; },
  arrow: (view, value) => { view.arrow = value ?? "any"; },
  glass: (view, value) => { view.glass = value ?? false; },
  overlayColor: (view, value) => { view.overlayColor = value; },
  backdropColor: (view, value) => { view.backdropColor = value; },
  scrim: (view, value) => { view.scrim = value ?? "dim"; },
  scrimColor: (view, value) => { view.scrimColor = value; },
  scrimMaterial: (view, value) => { view.scrimMaterial = value ?? "thin"; },
  scrimIntensity: (view, value) => { view.scrimIntensity = value ?? 1; },
  dismissOnScrimPress: (view, value) => { view.dismissOnScrimPress = value ?? false; },
  motion: (view, value) => { view.motion = value; },
  title: (view, value) => {
    view.title = value;
  },
  message: (view, value) => {
    view.message = value;
  },
  cancelLabel: (view, value) => {
    view.cancelLabel = value;
  },
  choices: (view, value) => {
    view.choices = value;
  },
  dark: (view, value) => {
    view.dark = value;
  },
  animatePresentation: (view, value) => {
    view.animatePresentation = value;
  },
  returnFocus: (view, value) => {
    view.returnFocus = value;
  },
  placementInsets: (view, value) => { view.placementInsets = value; },
  onChoice: (view, value) => {
    view.onChoice = value;
  },
  onCancel: (view, value) => {
    view.onCancel = value;
  },
});

export function DialogHost(props: ComponentProps<typeof NativeDialogHost>) {
  const insets = useOverlayRegion()?.insets;
  const pane = insets && (insets.left || insets.right || insets.top || insets.bottom) ? insets : undefined;
  return createElement(NativeDialogHost, { ...props, placementInsets: props.placementInsets ?? pane });
}
