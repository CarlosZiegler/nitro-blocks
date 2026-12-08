/**
 * Screenshots and videos are produced by the example app outside this build and stored in
 * `public/`. Pages ask here at build time which files exist, so a missing file renders a
 * placeholder instead of a broken image or an empty player.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Size = { width: number; height: number };
type PreviewCrop = { top: number; height: number };
export type Shot = { src: string; size: Size; crop?: PreviewCrop };
export type Clip = { src: string; poster?: string; size?: Size };
export type Appearance = "light" | "dark" | "glass";

const publicDir = fileURLToPath(new URL("../public/", import.meta.url));

function file(path: string): string | undefined {
  const absolute = join(publicDir, path);
  return existsSync(absolute) && statSync(absolute).size > 0 ? absolute : undefined;
}

function pngSize(buffer: Buffer): Size | undefined {
  if (buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") return undefined;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function jpegSize(buffer: Buffer): Size | undefined {
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return undefined;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) return undefined;
    const marker = buffer[offset + 1] ?? 0;
    const length = buffer.readUInt16BE(offset + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    offset += 2 + length;
  }
  return undefined;
}

/** The first video track's display size from its `tkhd` box (16.16 fixed point). */
function mp4Size(buffer: Buffer): Size | undefined {
  let index = buffer.indexOf("tkhd");
  while (index > 4) {
    const boxEnd = index - 4 + buffer.readUInt32BE(index - 4);
    if (boxEnd <= buffer.length && boxEnd - 8 > index) {
      const width = buffer.readUInt32BE(boxEnd - 8) / 65536;
      const height = buffer.readUInt32BE(boxEnd - 4) / 65536;
      if (width > 0 && height > 0) return { width: Math.round(width), height: Math.round(height) };
    }
    index = buffer.indexOf("tkhd", index + 4);
  }
  return undefined;
}

/** WebP canvas size from its VP8X, lossy VP8 or lossless VP8L chunk. */
function webpSize(buffer: Buffer): Size | undefined {
  if (buffer.length < 30 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WEBP") {
    return undefined;
  }
  const chunk = buffer.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
  }
  if (chunk === "VP8 ") {
    return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const bits = buffer.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return undefined;
}

function imageSize(absolute: string): Size | undefined {
  const buffer = readFileSync(absolute);
  return webpSize(buffer) ?? pngSize(buffer) ?? jpegSize(buffer);
}

// The Light and Dark captures share a 589 × 1280 canvas. End each preview
// after a complete example and keep the original capture for the dialog.
const previewTop = 180;
const previewBottom: Record<string, number> = {
  "accordion": 523,
  "action-sheet": 385,
  "alert": 624,
  "avatar": 575,
  "badge": 437,
  "bar-chart": 696,
  "button": 540,
  "card": 620,
  "checkbox": 586,
  "chip": 575,
  "close-button": 582,
  "color-picker": 745,
  "control-field": 423,
  "date-picker": 544,
  "description": 589,
  "dialog": 537,
  "empty-state": 669,
  "field-error": 568,
  "floating-action-button": 620,
  "gauge": 482,
  "glass-surface": 589,
  "icon-button": 613,
  "input": 433,
  "input-group": 433,
  "input-otp": 378,
  "label": 392,
  "line-chart": 700,
  "link-button": 426,
  "list-row": 929,
  "live-line": 627,
  "menu": 443,
  "popover": 350,
  "pressable-feedback": 575,
  "progress": 447,
  "radio-group": 565,
  "ring-chart": 1015,
  "scroll-shadow": 700,
  "search-field": 537,
  "secure-field": 561,
  "segmented-control": 492,
  "select": 558,
  "separator": 513,
  "sheet": 437,
  "skeleton": 475,
  "slider": 572,
  "sparkline": 561,
  "stepper": 586,
  "surface": 731,
  "switch": 620,
  "tabs": 776,
  "tag-group": 596,
  "text": 776,
  "text-area": 592,
  "text-field": 516,
  "toast": 773,
  "toggle-button": 724,
};

/** `/shots/<slug>-<appearance>.webp` (or `.png`) when the file exists at build time. */
export function shot(slug: string, appearance: Appearance): Shot | undefined {
  for (const extension of ["webp", "png"]) {
    const path = `shots/${slug}-${appearance}.${extension}`;
    const absolute = file(path);
    const size = absolute ? imageSize(absolute) : undefined;
    if (absolute && size) {
      const bottom = previewBottom[slug];
      const crop =
        appearance !== "glass" && size.width === 589 && size.height === 1280 && bottom
          ? { top: previewTop, height: bottom - previewTop }
          : undefined;
      return { src: `/${path}`, size, crop };
    }
  }
  return undefined;
}

export function shots(slug: string): (Shot & { appearance: Appearance })[] {
  return (["light", "dark", "glass"] as const).flatMap((appearance) => {
    const found = shot(slug, appearance);
    return found ? [{ ...found, appearance }] : [];
  });
}

/** `/videos/<name>.mp4` with its `.jpg` poster when they exist. */
export function clip(name: string): Clip | undefined {
  const video = file(`videos/${name}.mp4`);
  if (!video) return undefined;
  const posterFile = file(`videos/${name}.jpg`);
  const size = (posterFile ? imageSize(posterFile) : undefined) ?? mp4Size(readFileSync(video));
  return { src: `/videos/${name}.mp4`, poster: posterFile ? `/videos/${name}.jpg` : undefined, size };
}

export function isPortrait(size: Size | undefined): boolean {
  return size ? size.height > size.width : true;
}
