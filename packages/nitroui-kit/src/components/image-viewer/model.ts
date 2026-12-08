import type { Image } from "nitro-ui-renderer/hybrids";
import type { ActionDetails, ActionSource, ChangeStatus } from "../../core";
import { createSnapshotStore } from "../../core/value-store";
import { evictImages, isImageLoader, reasonDetails, type ImageLoadStatus, type ImageViewerItem } from "./primitive";

export type ReasonValueOptions<Value, Reason extends string> = {
  value?: Value;
  defaultValue?: Value;
  disabled?: boolean;
  onValueChange?: (value: Value, details: ActionDetails & { readonly reason: Reason }) => void;
};

/**
 * A controlled or uncontrolled value whose change details carry a `reason` next to the `source`.
 * Returns the kit's change statuses: a controlled change is `requested` until the owner renders it.
 */
export function createReasonValue<Value, Reason extends string>(
  options: () => ReasonValueOptions<Value, Reason>,
  fallback: Value,
) {
  const initial = options().defaultValue;
  const snapshot = createSnapshotStore<Value>(initial === undefined ? fallback : initial);
  const get = () => {
    const { value } = options();
    return value === undefined ? snapshot.getSnapshot() : value;
  };
  return {
    snapshot,
    get,
    change(next: Value, source: ActionSource, reason: Reason): ChangeStatus {
      const current = options();
      if (current.disabled) return "disabled";
      if (Object.is(next, get())) return "accepted";
      const details = reasonDetails(source, reason);
      current.onValueChange?.(next, details);
      if (details.defaultPrevented) return "refused";
      if (current.value !== undefined) return Object.is(next, get()) ? "accepted" : "requested";
      snapshot.set(next);
      return "accepted";
    },
  };
}

export type LoadedImage = { status: ImageLoadStatus; image?: Image };

type ImageEntry = { source: ImageViewerItem["image"]; value: LoadedImage };

const idle: LoadedImage = { status: "idle" };

/** The current page and its neighbours request images first. Older decoded images are kept in LRU order. */
export function createImageStore(limit = 6, concurrency = 3) {
  const entries = new Map<string, ImageEntry>();
  const listeners = new Set<() => void>();
  let wanted = new Map<string, ImageViewerItem["image"]>();
  let inFlight = 0;
  let version = 0;

  const emit = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const set = (key: string, entry: ImageEntry) => {
    entries.delete(key);
    entries.set(key, entry);
  };

  const trim = () => {
    const decoded = [...entries].filter(([, entry]) => entry.value.status === "loaded").map(([key]) => key);
    for (const key of evictImages(decoded, new Set(wanted.keys()), limit)) entries.delete(key);
  };

  const complete = (key: string, entry: ImageEntry, value: LoadedImage) => {
    inFlight -= 1;
    if (entries.get(key) === entry) {
      if (wanted.get(key) === entry.source) set(key, { source: entry.source, value });
      else entries.delete(key);
    }
    load();
    emit();
  };

  function load() {
    for (const [key, source] of wanted) {
      if (entries.has(key)) continue;
      if (!isImageLoader(source)) {
        set(key, { source, value: { status: "loaded", image: source } });
        continue;
      }
      if (inFlight >= concurrency) continue;
      const entry: ImageEntry = { source, value: { status: "loading" } };
      set(key, entry);
      inFlight += 1;
      // The renderer's full-resolution request has no cancellation handle. Count it until it settles.
      void Promise.resolve().then(() => source.loadImage()).then(
        (image) => complete(key, entry, { status: "loaded", image }),
        () => complete(key, entry, { status: "error" }),
      );
    }
    trim();
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getVersion: () => version,
    get(item: ImageViewerItem): LoadedImage {
      const entry = entries.get(item.key);
      return entry?.source === item.image ? entry.value : idle;
    },
    /** Update the load window, ordered from the selected page outwards. */
    setWindow(items: readonly ImageViewerItem[]) {
      wanted = new Map(items.slice(0, limit).map(({ key, image }) => [key, image]));
      for (const [key, entry] of entries) {
        if (wanted.has(key) ? wanted.get(key) !== entry.source : entry.value.status === "error") entries.delete(key);
      }
      for (const key of wanted.keys()) {
        const entry = entries.get(key);
        if (entry?.value.status === "loaded") set(key, entry);
      }
      load();
      emit();
    },
    retry(item: ImageViewerItem) {
      const entry = entries.get(item.key);
      if (entry?.value.status !== "error" || entry.source !== item.image || wanted.get(item.key) !== item.image) return;
      entries.delete(item.key);
      load();
      emit();
    },
    dispose() {
      wanted.clear();
      entries.clear();
    },
  };
}

export type ImageStore = ReturnType<typeof createImageStore>;
