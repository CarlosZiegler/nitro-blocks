import type { Image, ImageLoader } from "nitro-ui-renderer/hybrids";
import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";

/** One image: the renderer's `Image` or an `ImageLoader` (the same sources `Image` and `Avatar` take). */
export type ImageViewerItem = {
  /** Stable identity, e.g. the photo's record id. */
  key: string;
  image: Image | ImageLoader;
  /** The image's description, read by VoiceOver and TalkBack. Required: an image is not decorative here. */
  alt: string;
  caption?: string;
};

/** Why the viewer opened or closed. */
export type ImageViewerOpenReason =
  /** A `ImageViewer.Trigger` was activated. */
  | "trigger"
  /** The close button. */
  | "close-button"
  /** A swipe down past the threshold. */
  | "swipe"
  /** VoiceOver's escape gesture or Android's back. */
  | "escape"
  /** The controller or the agent. */
  | "command";

/** Why the shown image changed. */
export type ImageViewerIndexReason = "swipe" | "accessibility" | "command" | "trigger";

export type ImageViewerOpenDetails = ActionDetails & { readonly reason: ImageViewerOpenReason };
export type ImageViewerIndexDetails = ActionDetails & { readonly reason: ImageViewerIndexReason };

export type ImageLoadStatus = "idle" | "loading" | "loaded" | "error";

export type ImageViewerState = {
  open: boolean;
  index: number;
  count: number;
  /** The toolbar, counter and caption are shown. */
  chrome: boolean;
  /** Load status of the image the part belongs to (`page` and `status`), or of the current one. */
  status: ImageLoadStatus;
};

export type ImageViewerActions = {
  /** Open at `index` (defaults to the current image). */
  open(index?: number, source?: ActionSource): ChangeStatus;
  close(source?: ActionSource): ChangeStatus;
  select(index: number, source?: ActionSource): ChangeStatus;
  next(source?: ActionSource): ChangeStatus;
  previous(source?: ActionSource): ChangeStatus;
  share(source?: ActionSource): ActionStatus;
  save(source?: ActionSource): ActionStatus;
};

export const imageViewerPrimitive = definePrimitive<ImageViewerState, ImageViewerActions>()({
  parts: ["root", "trigger", "content", "page", "toolbar", "counter", "caption", "action", "status"],
});

export function reasonDetails<Reason extends string>(
  source: ActionSource,
  reason: Reason,
): ActionDetails & { readonly reason: Reason } {
  const details = actionDetails(source);
  return {
    reason,
    get source() {
      return details.source;
    },
    get defaultPrevented() {
      return details.defaultPrevented;
    },
    preventDefault() {
      details.preventDefault();
    },
  };
}

export function isImageLoader(image: Image | ImageLoader): image is ImageLoader {
  return typeof (image as { loadImage?: unknown }).loadImage === "function";
}

/** The fitted frame of an image inside a box, centered, as the native viewer computes it. */
export function fitFrame(image: { width: number; height: number }, box: { width: number; height: number }) {
  if (image.width <= 0 || image.height <= 0 || box.width <= 0 || box.height <= 0) {
    return { x: 0, y: 0, width: box.width, height: box.height };
  }
  const scale = Math.min(box.width / image.width, box.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height };
}

/**
 * How far a drag down has gone toward dismissing, 0…1, from the distance and the box height.
 * The scrim fades by this amount; the native viewer uses the same curve.
 */
export function dismissProgress(distance: number, height: number) {
  if (height <= 0) return 0;
  return Math.min(Math.max(distance / (height * 0.45), 0), 1);
}

/** A release closes the viewer when the drag went far enough or was flung down fast enough. */
export function shouldDismiss(distance: number, velocity: number, height: number) {
  return distance > 0 && ((distance > height * 0.12 && velocity >= 0) || velocity > 900);
}

/**
 * Images to keep decoded: the current one, its neighbours and the most recent others up to
 * `limit`. Returns the keys to drop, oldest first.
 */
export function evictImages(order: readonly string[], keep: ReadonlySet<string>, limit: number): string[] {
  const overflow = order.length - limit;
  if (overflow <= 0) return [];
  const drop: string[] = [];
  for (const key of order) {
    if (drop.length >= overflow) break;
    if (!keep.has(key)) drop.push(key);
  }
  return drop;
}

/** The default counter, language neutral: "2 / 5". */
export function defaultCounterLabel(position: number, count: number) {
  return `${position} / ${count}`;
}

/** The default spoken zoom, language neutral: "250%". */
export function defaultZoomLabel(scale: number) {
  return `${Math.round(scale * 100)}%`;
}
