import { createElement, type Ref } from "react";
import { processColor, registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { motionDuration, useTheme } from "../../theme";
import { joinHints, useSemanticsAugment } from "./augment";
import { NativeSemanticsView, type AccessibilityAction } from "./NativeSemanticsView.nitro";

export { announce, isReduceMotionEnabled, isReduceTransparencyEnabled } from "./service";

export type SemanticRole =
  | "button"
  | "checkbox"
  | "switch"
  | "radio"
  | "tab"
  | "link"
  | "image"
  | "text"
  | "slider"
  | "group"
  | "menuitem"
  | "alert"
  | "progressbar"
  | "search";

export interface SemanticsProps extends SharedViewProps {
  label?: string;
  role?: SemanticRole;
  value?: string;
  hint?: string;
  selected?: boolean;
  checked?: "checked" | "unchecked" | "mixed";
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  heading?: boolean;
  accessibilityHidden?: boolean;
  actions?: AccessibilityAction[];
  onActivate?: () => void;
  /** Takes precedence over onActivate and distinguishes touch from other activation. */
  onActivateWithOrigin?: (fromTouch: boolean) => void;
  /**
   * How an activatable element answers a touch on iOS. `dim` (the default) fades the whole element;
   * `highlight` tints its background with the foreground and leaves the content untouched, for
   * full-width rows whose text should stay steady. `scale` adds the press scale of `Button` to that
   * tint, for a solid control that should feel like a button; reduced motion keeps only the tint.
   * Android draws its ripple either way, and scales for `scale`. `none` leaves the press to a
   * wrapper, such as the press scale of a card.
   */
  pressLook?: "dim" | "highlight" | "scale" | "none";
}

/** Press feedback the theme decides, so every element dims and releases alike. */
type SemanticsHostProps = Omit<SemanticsProps, "pressLook"> & {
  pressedOpacity?: number;
  releaseDuration?: number;
  highlightOpacity?: number;
  highlightColor?: string;
  pressedScale?: number;
  pressInDuration?: number;
  scaleReleaseDuration?: number;
  scaleReleaseDampingRatio?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSemantics: { view: NativeSemanticsView; props: SemanticsHostProps };
  }
}

const SemanticsHost = registerView("KitSemantics", () => new NativeSemanticsView(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  role: (view, value) => {
    view.role = value;
  },
  value: (view, value) => {
    view.value = value;
  },
  hint: (view, value) => {
    view.hint = value;
  },
  checked: (view, value) => {
    view.checked = value;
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
  heading: (view, value) => {
    view.heading = value ?? false;
  },
  accessibilityHidden: (view, value) => {
    view.accessibilityHidden = value ?? false;
  },
  actions: (view, value) => {
    view.actions = value ?? [];
  },
  onActivate: (view, handler) => {
    view.onActivate = handler;
  },
  onActivateWithOrigin: (view, handler) => {
    view.onActivateWithOrigin = handler;
  },
  pressedOpacity: (view, value) => {
    view.pressedOpacity = value ?? 1;
  },
  releaseDuration: (view, value) => {
    view.releaseDuration = value ?? 0;
  },
  highlightOpacity: (view, value) => {
    view.highlightOpacity = value ?? 0;
  },
  highlightColor: (view, value) => {
    view.highlightColor = value === undefined ? undefined : processColor(value);
  },
  pressedScale: (view, value) => {
    view.pressedScale = value ?? 1;
  },
  pressInDuration: (view, value) => {
    view.pressInDuration = value ?? 0.08;
  },
  scaleReleaseDuration: (view, value) => {
    view.scaleReleaseDuration = value ?? 0.3;
  },
  scaleReleaseDampingRatio: (view, value) => {
    view.scaleReleaseDampingRatio = value ?? 0.86;
  },
});

/**
 * One accessibility element, optionally activatable. The press follows the theme: a dim to
 * `motion.pressedOpacity`, or with `pressLook="highlight"` a `motion.highlightOpacity` tint behind
 * the content (plus `motion.pressedScale` with `pressLook="scale"`), and a
 * `motion.duration.stateChange` fade on release, which reduced motion turns into an immediate
 * change. Even the shortest tap keeps its pressed look on screen for a moment.
 */
export function Semantics({ ref, pressLook = "dim", ...props }: SemanticsProps & { ref?: Ref<NativeSemanticsView> }) {
  const theme = useTheme();
  const { motion, colors } = theme.tokens;
  const highlight = pressLook === "highlight" || pressLook === "scale";
  const scales = pressLook === "scale" && !theme.reducedMotion;
  const augmented = useSemanticsAugment(Boolean(props.onActivate || props.onActivateWithOrigin));
  const element = createElement(SemanticsHost, {
    ...props,
    ...(augmented && {
      hint: joinHints(props.hint, augmented.augment.hint),
      actions: augmented.augment.actions?.length
        ? [...(props.actions ?? []), ...augmented.augment.actions]
        : props.actions,
    }),
    ref,
    pressedOpacity: pressLook === "none" ? 1 : motion.pressedOpacity,
    releaseDuration: motionDuration(theme, "stateChange"),
    highlightOpacity: highlight ? motion.highlightOpacity : 0,
    highlightColor: highlight ? colors.foreground : undefined,
    pressedScale: scales ? motion.pressedScale : 1,
    pressInDuration: motion.duration.pressIn,
    scaleReleaseDuration: motion.spring.snappy.duration,
    scaleReleaseDampingRatio: motion.spring.snappy.dampingRatio,
  });
  return augmented ? augmented.wrap(element) : element;
}
