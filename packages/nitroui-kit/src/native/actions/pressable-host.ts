import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativePressable } from "./NativePressable.nitro";

export type PressableRole = "button" | "link";

export type PressableHostProps = SharedViewProps & {
  label: string;
  role?: PressableRole;
  hint?: string;
  value?: string;
  selected?: boolean;
  /** No press, no feedback; assistive technology reports the control as dimmed. */
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  /** The smallest touch area in points (iOS) or dp (Android). */
  minimumHitSize?: number;
  /** Seconds before a held touch becomes a long press (iOS). */
  longPressDuration?: number;
  /** The assistive action name for the long press. Without it the long press is touch only. */
  longPressLabel?: string;
  onPress?: (isTouch: boolean) => void;
  onLongPress?: (isTouch: boolean) => void;
  onPressedChange?: (pressed: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitPressable: { view: NativePressable; props: PressableHostProps };
  }
}

/**
 * The accessible touch target of every action in the kit. It speaks for its content, tracks the
 * finger natively and reports `onPressedChange`, `onPress` and `onLongPress`.
 */
export const PressableHost = registerView("KitPressable", () => new NativePressable(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  role: (view, value) => {
    view.role = value ?? "button";
  },
  hint: (view, value) => {
    view.hint = value;
  },
  value: (view, value) => {
    view.value = value;
  },
  selected: (view, value) => {
    view.selected = value ?? false;
  },
  disabled: (view, value) => {
    view.disabled = value ?? false;
  },
  busy: (view, value) => {
    view.busy = value ?? false;
  },
  busyLabel: (view, value) => {
    view.busyLabel = value;
  },
  minimumHitSize: (view, value) => {
    view.minimumHitSize = value ?? 44;
  },
  longPressDuration: (view, value) => {
    view.longPressDuration = value ?? 0.5;
  },
  longPressLabel: (view, value) => {
    view.longPressLabel = value;
  },
  onPress: (view, handler) => {
    view.onPress = handler;
  },
  onLongPress: (view, handler) => {
    view.onLongPress = handler;
  },
  onPressedChange: (view, handler) => {
    view.onPressedChange = handler;
  },
});
