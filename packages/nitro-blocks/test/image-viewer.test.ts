import { expect, test } from "bun:test";
import type { Image, ImageLoader } from "nitro-ui-renderer/hybrids";
import { createImageStore, createReasonValue } from "../src/components/image-viewer/model";
import {
  defaultCounterLabel,
  defaultZoomLabel,
  dismissProgress,
  evictImages,
  fitFrame,
  isImageLoader,
  reasonDetails,
  shouldDismiss,
  type ImageViewerItem,
  type ImageViewerOpenReason,
} from "../src/components/image-viewer/primitive";
import { imageViewerStyles } from "../src/components/image-viewer/styles";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";

const image = { width: 400, height: 300 } as unknown as Image;

function loader(result: () => Promise<Image>): ImageLoader {
  return { loadImage: result } as unknown as ImageLoader;
}

test("an image fits its box, centered, keeping its aspect ratio", () => {
  expect(fitFrame({ width: 400, height: 300 }, { width: 390, height: 844 })).toEqual({
    x: 0,
    y: (844 - 292.5) / 2,
    width: 390,
    height: 292.5,
  });
  expect(fitFrame({ width: 0, height: 0 }, { width: 100, height: 50 })).toEqual({ x: 0, y: 0, width: 100, height: 50 });
});

test("the swipe down fades by distance and dismisses by distance or speed", () => {
  expect(dismissProgress(0, 800)).toBe(0);
  expect(dismissProgress(180, 800)).toBeCloseTo(0.5, 5);
  expect(dismissProgress(-1000, 800)).toBe(0);
  expect(dismissProgress(1000, 800)).toBe(1);
  expect(shouldDismiss(120, 10, 800)).toBe(true);
  expect(shouldDismiss(40, 200, 800)).toBe(false);
  expect(shouldDismiss(40, 1200, 800)).toBe(true);
  expect(shouldDismiss(120, -300, 800)).toBe(false);
  expect(shouldDismiss(-120, -1200, 800)).toBe(false);
  expect(shouldDismiss(-120, 1200, 800)).toBe(false);
});

test("decoded images beyond the limit go oldest first, never the kept ones", () => {
  expect(evictImages(["a", "b", "c", "d"], new Set(["a"]), 2)).toEqual(["b", "c"]);
  expect(evictImages(["a", "b"], new Set(), 3)).toEqual([]);
});

test("open and index changes carry a reason and respect a controlled owner", () => {
  const reasons: ImageViewerOpenReason[] = [];
  let owner: boolean | undefined;
  const model = createReasonValue<boolean, ImageViewerOpenReason>(
    () => ({ value: owner, onValueChange: (_, details) => reasons.push(details.reason) }),
    false,
  );
  expect(model.change(true, "user", "trigger")).toBe("accepted");
  expect(model.get()).toBe(true);
  owner = true;
  expect(model.change(false, "user", "swipe")).toBe("requested");
  expect(reasons).toEqual(["trigger", "swipe"]);
  const declined = createReasonValue<boolean, ImageViewerOpenReason>(
    () => ({ onValueChange: (_, details) => details.preventDefault() }),
    false,
  );
  expect(declined.change(true, "agent", "command")).toBe("refused");
  expect(reasonDetails("api", "escape").source).toBe("api");
});

test("the image store loads once, reports failures and retries", async () => {
  let calls = 0;
  let fail = true;
  const item: ImageViewerItem = {
    key: "lisbon",
    alt: "Lisbon at dusk",
    image: loader(() => {
      calls += 1;
      return fail ? Promise.reject(new Error("offline")) : Promise.resolve(image);
    }),
  };
  const store = createImageStore();
  const versions: number[] = [];
  store.subscribe(() => versions.push(store.getVersion()));
  store.setWindow([item]);
  store.setWindow([item]);
  expect(store.get(item).status).toBe("loading");
  await Bun.sleep(0);
  expect(store.get(item).status).toBe("error");
  expect(calls).toBe(1);
  fail = false;
  store.retry(item);
  await Bun.sleep(0);
  expect(store.get(item)).toEqual({ status: "loaded", image });
  expect(calls).toBe(2);
  expect(versions.length).toBeGreaterThanOrEqual(3);
  store.dispose();
});

test("completion evicts the oldest decoded image and keeps the selected item", async () => {
  const store = createImageStore(2);
  const a = { key: "a", alt: "A", image };
  const b = { key: "b", alt: "B", image };
  const c = { key: "c", alt: "C", image: loader(() => Promise.resolve(image)) };
  store.setWindow([a]);
  store.setWindow([b, c]);
  expect(store.get(a).status).toBe("loaded");
  expect(store.get(c).status).toBe("loading");
  await Bun.sleep(0);
  expect(store.get(a).status).toBe("idle");
  expect(store.get(b).status).toBe("loaded");
  expect(store.get(c).status).toBe("loaded");
  expect(isImageLoader(image)).toBe(false);
  expect(isImageLoader(c.image)).toBe(true);
});

test("rapid jumps bound in-flight loads, abandon the old queue and discard stale completions", async () => {
  const store = createImageStore(6, 2);
  const loads = new Map<string, (image: Image) => void>();
  const items = Array.from({ length: 10 }, (_, index) => {
    const key = String(index);
    return { key, alt: key, image: loader(() => new Promise((resolve) => loads.set(key, resolve))) };
  });
  store.setWindow(items.slice(0, 3));
  await Bun.sleep(0);
  expect([...loads.keys()]).toEqual(["0", "1"]);
  for (let index = 3; index <= 7; index += 1) store.setWindow(items.slice(index, index + 3));
  loads.get("1")!(image);
  await Bun.sleep(0);
  expect([...loads.keys()]).toEqual(["0", "1", "7"]);
  expect(store.get(items[1]!).status).toBe("idle");
  loads.get("0")!(image);
  await Bun.sleep(0);
  expect([...loads.keys()]).toEqual(["0", "1", "7", "8"]);
  store.dispose();
  loads.get("7")!(image);
  loads.get("8")!(image);
  await Bun.sleep(0);
  expect(store.get(items[7]!).status).toBe("idle");
  expect(loads.has("9")).toBe(false);
});

test("a stable key switches sources immediately and ignores the earlier request", async () => {
  const store = createImageStore();
  const old = Promise.withResolvers<Image>();
  const replacement = Promise.withResolvers<Image>();
  const first = { key: "photo", alt: "Photo", image: loader(() => old.promise) };
  const second = { ...first, image: loader(() => replacement.promise) };
  const third = { ...first, image };
  store.setWindow([first]);
  await Bun.sleep(0);
  expect(store.get(second).status).toBe("idle");
  store.setWindow([second]);
  old.resolve(image);
  await Bun.sleep(0);
  expect(store.get(second).status).toBe("loading");
  const newer = { width: 800, height: 600 } as unknown as Image;
  replacement.resolve(newer);
  await Bun.sleep(0);
  expect(store.get(second)).toEqual({ status: "loaded", image: newer });
  store.setWindow([third]);
  expect(store.get(second).status).toBe("idle");
  expect(store.get(third)).toEqual({ status: "loaded", image });
});

test("default labels are language neutral and the chrome keeps theme colors", () => {
  expect(defaultCounterLabel(3, 12)).toBe("3 / 12");
  expect(defaultZoomLabel(2.5)).toBe("250%");
  const tokens = defaultTokens.dark;
  const state = { open: true, index: 0, count: 2, chrome: true, status: "loaded" as const };
  const content = resolvePartStyle("content", { tokens, variant: "default", size: "md", state }, imageViewerStyles, undefined);
  expect(content.style?.background).toBe(tokens.colors.background);
  const toolbar = resolvePartStyle("toolbar", { tokens, variant: "default", size: "md", state }, imageViewerStyles, undefined);
  expect(toolbar.layout?.height).toBeGreaterThanOrEqual(44);
});

test("reopening a pending image ignores the prior completion and reports the new failure", async () => {
  const store = createImageStore();
  const first = Promise.withResolvers<Image>();
  const second = Promise.withResolvers<Image>();
  let attempts = 0;
  const item: ImageViewerItem = {
    key: "photo",
    alt: "Photo",
    image: loader(() => {
      attempts += 1;
      return attempts === 1 ? first.promise : second.promise;
    }),
  };

  store.setWindow([item]);
  await Bun.sleep(0);
  store.dispose();
  store.setWindow([item]);

  first.resolve(image);
  await Bun.sleep(0);
  expect(attempts).toBe(2);
  expect(store.get(item).status).toBe("loading");

  second.reject(new Error("The new image failed to load."));
  await Bun.sleep(0);
  expect(store.get(item).status).toBe("error");
  store.dispose();
});
