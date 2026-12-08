import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeTooltipAnchor } from "./NativeTooltipAnchor.nitro";

type HostProps = SharedViewProps & {
  longPress: boolean;
  longPressDuration: number;
  hover: boolean;
  focus: boolean;
  onLongPress(): void;
  onLongPressEnd(): void;
  onHoverChange(inside: boolean): void;
  onFocusChange(focused: boolean): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitTooltipAnchor: { view: NativeTooltipAnchor; props: HostProps };
  }
}

/** Wraps the described control and reports long press, hover and focus. */
export const TooltipAnchorHost = registerView("KitTooltipAnchor", () => new NativeTooltipAnchor(), {
  ...viewPropsSetters,
  longPress: (view, value) => { view.longPress = value; },
  longPressDuration: (view, value) => { view.longPressDuration = value; },
  hover: (view, value) => { view.hover = value; },
  focus: (view, value) => { view.focus = value; },
  onLongPress: (view, value) => { view.onLongPress = value; },
  onLongPressEnd: (view, value) => { view.onLongPressEnd = value; },
  onHoverChange: (view, value) => { view.onHoverChange = value; },
  onFocusChange: (view, value) => { view.onFocusChange = value; },
});
