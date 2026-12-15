import type { ReactNode, Ref } from "react";
import type { Controller, ValueOptions } from "../../core";
import type { SettleChange } from "../../core/use-settle-change";
import { overlayButtonStyle } from "../../native/presentation/overlay-trigger";
import type { OverlayBackdropOptions, OverlayChangeDetails } from "../../native/presentation/overlay-backdrop";
import type { NativeSemanticsView } from "../../native/semantics/NativeSemanticsView.nitro";
import { createParts, type PartProps, type PartStyleResolver, type PartStyles, type StyleContext } from "../../parts";
import { textStyle } from "../../theme";
import { dialogPrimitive, type DialogAction, type DialogActions, type DialogState } from "./primitive";

export type DialogPart = (typeof dialogPrimitive.parts)[number];
export type DialogVariant = "alert" | "confirm" | "custom";
export type DialogSize = "system" | "bounded";
export type DialogStyles = PartStyles<DialogPart, DialogVariant, DialogSize, DialogState>;
/**
 * The overlay options apply to the `custom` variant, which draws its own overlay. `alert` and
 * `confirm` keep the system's.
 */
export type DialogProps = Omit<ValueOptions<boolean>, "onValueCommit" | "onValueChange"> & OverlayBackdropOptions & {
  /** Visibility request with its `source` and, when known, its `reason`. */
  onValueChange?: (value: boolean, details: OverlayChangeDetails) => void;
  label: string;
  title: string;
  description?: string;
  cancelLabel: string;
  actions?: readonly DialogAction[];
  variant?: DialogVariant;
  size?: DialogSize;
  styles?: DialogStyles;
  api?: Controller<DialogActions>;
  agentId?: string;
  children?: ReactNode;
};
export type DialogInstance = {
  context: StyleContext<DialogVariant, DialogSize, DialogState>;
  props: DialogProps;
  style: PartStyleResolver<DialogPart>;
  api: DialogActions;
  read(): boolean;
  settleChange: SettleChange;
  trigger: Ref<NativeSemanticsView>;
  returnFocus: NativeSemanticsView | undefined;
};
export const parts = createParts<DialogPart, DialogInstance>("Dialog");
export const defaults: DialogStyles = {
  trigger: overlayButtonStyle,
  action: overlayButtonStyle,
  cancel: ({ tokens }) => overlayButtonStyle({ tokens, state: { disabled: false } }),
  content: ({ tokens }) => ({
    layout: { height: 248, maxWidth: 420, padding: tokens.spacing.xl, gap: tokens.spacing.md },
    style: { background: tokens.colors.overlay, cornerRadius: tokens.radius.card, cornerCurve: "continuous" },
  }),
  title: ({ tokens }) => ({
    text: textStyle(tokens, "title2", tokens.colors.overlayForeground),
  }),
  description: ({ tokens }) => ({
    text: textStyle(tokens, "body", tokens.colors.muted),
  }),
};

export function useDialogPart(props: PartProps<DialogPart>, defaultPart: DialogPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}
