import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import {
  NativeCarousel,
  type CarouselAccessibilityKind,
  type CarouselEffectKind,
  type CarouselMoveReason,
  type CarouselSnapKind,
  type StripDirection,
} from "./NativeCarousel.nitro";

export type CarouselHostProps = SharedViewProps & {
  snapOffsets: number[];
  cycleLength: number;
  virtualCount: number;
  contentLength: number;
  restingIndex: number;
  direction: StripDirection;
  effect: CarouselEffectKind;
  effectIntensity: number;
  snap: CarouselSnapKind;
  autoplayInterval: number;
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  scrollEnabled: boolean;
  accessibilityMode: CarouselAccessibilityKind;
  accessibilityText: string;
  accessibilityValues: string[];
  accessibilityHintText?: string;
  linkId: string;
  onIndexChange?: (index: number, reason: CarouselMoveReason) => void;
  onVisibleRangeChange?: (first: number, last: number) => void;
  onViewportChange?: (width: number, height: number) => void;
  onSettle?: (index: number) => void;
  onActivate?: () => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitCarousel: { view: NativeCarousel; props: CarouselHostProps };
  }
}

export const CarouselHost = registerView("KitCarousel", () => new NativeCarousel(), {
  ...viewPropsSetters,
  snapOffsets: (view, value) => {
    view.snapOffsets = value;
  },
  cycleLength: (view, value) => {
    view.cycleLength = value;
  },
  virtualCount: (view, value) => {
    view.virtualCount = value;
  },
  contentLength: (view, value) => {
    view.contentLength = value;
  },
  restingIndex: (view, value) => {
    view.restingIndex = value;
  },
  direction: (view, value) => {
    view.direction = value;
  },
  effect: (view, value) => {
    view.effect = value;
  },
  effectIntensity: (view, value) => {
    view.effectIntensity = value;
  },
  snap: (view, value) => {
    view.snap = value;
  },
  autoplayInterval: (view, value) => {
    view.autoplayInterval = value;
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
  scrollEnabled: (view, value) => {
    view.scrollEnabled = value;
  },
  accessibilityMode: (view, value) => {
    view.accessibilityMode = value;
  },
  accessibilityText: (view, value) => {
    view.accessibilityText = value;
  },
  accessibilityValues: (view, value) => {
    view.accessibilityValues = value;
  },
  accessibilityHintText: (view, value) => {
    view.accessibilityHintText = value;
  },
  linkId: (view, value) => {
    view.linkId = value;
  },
  onIndexChange: (view, handler) => {
    view.onIndexChange = handler;
  },
  onVisibleRangeChange: (view, handler) => {
    view.onVisibleRangeChange = handler;
  },
  onViewportChange: (view, handler) => {
    view.onViewportChange = handler;
  },
  onSettle: (view, handler) => {
    view.onSettle = handler;
  },
  onActivate: (view, handler) => {
    view.onActivate = handler;
  },
});
