import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativePersistentSheet, type PersistentSheetDetent } from "./NativePersistentSheet.nitro";
import { NativeSheetFollower, type SheetFollowerEffect } from "./NativeSheetFollower.nitro";
import { NativeSheetHandle } from "./NativeSheetHandle.nitro";

export type PersistentSheetHostProps = SharedViewProps & {
  detents: PersistentSheetDetent[];
  springResponse: number;
  springDamping: number;
  reduceMotion: boolean;
  dragEnabled: boolean;
  expandOnKeyboard: boolean;
  label: string;
  onSnap(index: number, reason: string): void;
  onPosition?(height: number, progress: number): void;
};

export type SheetFollowerHostProps = SharedViewProps & {
  sheet?: NativePersistentSheet;
  effect: SheetFollowerEffect;
  maxOpacity?: number;
  mirrorForRightToLeft?: boolean;
};

export type SheetHandleHostProps = SharedViewProps & {
  sheet?: NativePersistentSheet;
  label: string;
  detentLabels: string[];
  expandLabel: string;
  collapseLabel: string;
  pressOpacity: number;
  pressReleaseDuration: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitPersistentSheet: { view: NativePersistentSheet; props: PersistentSheetHostProps };
    KitSheetFollower: { view: NativeSheetFollower; props: SheetFollowerHostProps };
    KitSheetHandle: { view: NativeSheetHandle; props: SheetHandleHostProps };
  }
}

export const PersistentSheetHost = registerView("KitPersistentSheet", () => new NativePersistentSheet(), {
  ...viewPropsSetters,
  detents: (view, value) => { view.detents = value; },
  springResponse: (view, value) => { view.springResponse = value; },
  springDamping: (view, value) => { view.springDamping = value; },
  reduceMotion: (view, value) => { view.reduceMotion = value; },
  dragEnabled: (view, value) => { view.dragEnabled = value; },
  expandOnKeyboard: (view, value) => { view.expandOnKeyboard = value; },
  label: (view, value) => { view.label = value; },
  onSnap: (view, value) => { view.onSnap = value; },
  onPosition: (view, value) => { view.onPosition = value; },
});

export const SheetFollowerHost = registerView("KitSheetFollower", () => new NativeSheetFollower(), {
  ...viewPropsSetters,
  sheet: (view, value) => { view.sheet = value; },
  effect: (view, value) => { view.effect = value; },
  maxOpacity: (view, value) => { view.maxOpacity = value ?? 1; },
  mirrorForRightToLeft: (view, value) => { view.mirrorForRightToLeft = value ?? false; },
});

export const SheetHandleHost = registerView("KitSheetHandle", () => new NativeSheetHandle(), {
  ...viewPropsSetters,
  sheet: (view, value) => { view.sheet = value; },
  label: (view, value) => { view.label = value; },
  detentLabels: (view, value) => { view.detentLabels = value; },
  expandLabel: (view, value) => { view.expandLabel = value; },
  collapseLabel: (view, value) => { view.collapseLabel = value; },
  pressOpacity: (view, value) => { view.pressOpacity = value; },
  pressReleaseDuration: (view, value) => { view.pressReleaseDuration = value; },
});
