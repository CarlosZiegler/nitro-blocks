import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeDialog";

export type DialogPresentation = "dialog" | "popover" | "action-sheet";
export type PopoverArrow = "any" | "up" | "down" | "left" | "right";
export type ScrimStyle = "dim" | "blur" | "none";
export type ScrimMaterial = "ultraThin" | "thin" | "regular" | "thick";
/** Why the platform asked to dismiss: the cancel control, the overlay, or escape/back/system. */
export type DismissReason = "cancel" | "overlay" | "escape";

export interface PresentationMotion {
  enterDuration: number;
  enterDampingRatio: number;
  exitDuration: number;
  exitDampingRatio: number;
  scale: number;
  offset: number;
  reduced: boolean;
}

export interface DialogChoice {
  id: string;
  label: string;
  disabled: boolean;
  destructive: boolean;
  cancel?: boolean;
}

/** Window-edge insets in points for the pane that contains an overlay. */
export interface DialogPlacementInsets {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeDialog" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeDialog" } })
export declare class NativeDialog extends View {
  public constructor();
  open: boolean;
  custom: boolean;
  presentationMode: DialogPresentation;
  arrow: PopoverArrow;
  glass: boolean;
  overlayColor: number | undefined;
  backdropColor: number | undefined;
  scrim: ScrimStyle;
  scrimColor: number | undefined;
  scrimMaterial: ScrimMaterial;
  scrimIntensity: number;
  dismissOnScrimPress: boolean;
  motion: PresentationMotion | undefined;
  title: string;
  message: string | undefined;
  cancelLabel: string;
  choices: DialogChoice[];
  dark: boolean;
  animatePresentation: boolean;
  returnFocus: View | undefined;
  /**
   * Constrains dialogs and popovers to this region intersected with the platform safe area.
   * System alerts and action sheets on iOS place themselves.
   */
  placementInsets: DialogPlacementInsets | undefined;
  onChoice: ((id: string) => void) | undefined;
  onCancel: ((reason: DismissReason) => void) | undefined;
}
