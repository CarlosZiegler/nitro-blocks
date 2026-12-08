import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import {
  NativeScrollShadow,
  type ScrollShadowOrientation,
  type ScrollShadowVisibility,
} from "./NativeScrollShadow.nitro";

export type { ScrollShadowOrientation, ScrollShadowVisibility };

export type ScrollShadowHostProps = SharedViewProps & {
  size?: number;
  orientation?: ScrollShadowOrientation;
  visibility?: ScrollShadowVisibility;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitScrollShadow: { view: NativeScrollShadow; props: ScrollShadowHostProps };
  }
}

/** The native fade host. Its first child must be a NitroUI `ScrollView`. */
export const ScrollShadowHost = registerView("KitScrollShadow", () => new NativeScrollShadow(), {
  ...viewPropsSetters,
  size: (view, value) => {
    view.size = value ?? 24;
  },
  orientation: (view, value) => {
    view.orientation = value ?? "vertical";
  },
  visibility: (view, value) => {
    view.visibility = value ?? "auto";
  },
});
