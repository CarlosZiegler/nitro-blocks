import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeHorizontalScrollView } from "./NativeHorizontalScrollView.nitro";

/**
 * NitroUI's Starlight provider (0.2.1 through 0.3.0) measures scroll content at its intrinsic height only.
 * The end margin expands the width available for measuring the scroll view's sole child.
 * The margin is outside the child's frame, so it never adds blank scrollable space.
 */
export const horizontalScrollContent = {
  flexDirection: "row",
  flexShrink: 0,
  marginRight: -1_000_000,
} as const satisfies SharedViewProps["layout"];

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitHorizontalScrollView: {
      view: NativeHorizontalScrollView;
      props: SharedViewProps & { showsIndicator?: boolean };
    };
  }
}

export const AndroidHorizontalScrollView = registerView(
  "KitHorizontalScrollView",
  () => new NativeHorizontalScrollView(),
  {
    ...viewPropsSetters,
    showsIndicator: (view, value) => {
      view.showsIndicator = value ?? true;
    },
  },
);
