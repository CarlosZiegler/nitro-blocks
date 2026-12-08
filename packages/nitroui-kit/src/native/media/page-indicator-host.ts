import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { StripDirection } from "./NativeCarousel.nitro";
import { NativePageIndicator, type PageIndicatorKind, type PageIndicatorSelectReason } from "./NativePageIndicator.nitro";

export type PageIndicatorHostProps = SharedViewProps & {
  count: number;
  progress: number;
  linkId: string;
  loops: boolean;
  kind: PageIndicatorKind;
  dotSize: number;
  activeLength: number;
  spacing: number;
  activeColor: number;
  inactiveColor: number;
  maxVisible: number;
  direction: StripDirection;
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  interactive: boolean;
  accessibilityText: string;
  accessibilityValues: string[];
  onSelect?: (index: number, reason: PageIndicatorSelectReason) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitPageIndicator: { view: NativePageIndicator; props: PageIndicatorHostProps };
  }
}

export const PageIndicatorHost = registerView("KitPageIndicator", () => new NativePageIndicator(), {
  ...viewPropsSetters,
  count: (view, value) => {
    view.count = value;
  },
  progress: (view, value) => {
    view.progress = value;
  },
  linkId: (view, value) => {
    view.linkId = value;
  },
  loops: (view, value) => {
    view.loops = value;
  },
  kind: (view, value) => {
    view.kind = value;
  },
  dotSize: (view, value) => {
    view.dotSize = value;
  },
  activeLength: (view, value) => {
    view.activeLength = value;
  },
  spacing: (view, value) => {
    view.spacing = value;
  },
  activeColor: (view, value) => {
    view.activeColor = value;
  },
  inactiveColor: (view, value) => {
    view.inactiveColor = value;
  },
  maxVisible: (view, value) => {
    view.maxVisible = value;
  },
  direction: (view, value) => {
    view.direction = value;
  },
  reducedMotion: (view, value) => {
    view.reducedMotion = value;
  },
  springDuration: (view, value) => {
    view.springDuration = value;
  },
  springDamping: (view, value) => {
    view.springDamping = value;
  },
  interactive: (view, value) => {
    view.interactive = value;
  },
  accessibilityText: (view, value) => {
    view.accessibilityText = value;
  },
  accessibilityValues: (view, value) => {
    view.accessibilityValues = value;
  },
  onSelect: (view, handler) => {
    view.onSelect = handler;
  },
});
