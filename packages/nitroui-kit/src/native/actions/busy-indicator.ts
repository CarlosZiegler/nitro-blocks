import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeBusyIndicator } from "./NativeBusyIndicator.nitro";

type BusyIndicatorProps = Omit<SharedViewProps, "children"> & {
  color?: ColorValue;
  /** The spinner's width and height in points. */
  diameter?: number;
  /** A static spinner replaces the motion when the person asked for less of it. */
  animating?: boolean;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitBusyIndicator: { view: NativeBusyIndicator; props: BusyIndicatorProps };
  }
}

/** The platform spinner inside a busy control. The control speaks the busy state, so this is silent. */
export const BusyIndicatorHost = registerView("KitBusyIndicator", () => new NativeBusyIndicator(), {
  ...viewPropsSetters,
  color: (view, value) => {
    view.color = value === undefined ? undefined : processColor(value);
  },
  diameter: (view, value) => {
    view.diameter = value ?? 20;
  },
  animating: (view, value) => {
    view.animating = value ?? true;
  },
});
