import {
  cloudLookupLimits,
  crashLimits,
  createLookup,
  frameFunctionName,
  frameSignature,
  groupingFrames,
  groupingKey,
  mappingsFit,
  measureSourceMap,
  sha256Hex,
  type CrashFrame,
  type CrashKind,
  type SourceMapLookup,
  type SourceMapV3,
  type SymbolicatedFrame,
} from "nitro-blocks-cloud-contract";

type MapBindings = { DB: D1Database; ARTIFACTS: Pick<R2Bucket, "get"> };

/**
 * Decoded maps stay in the isolate for the next batches, bounded by count and by the memory of their
 * decoded mappings: a Worker isolate has 128 MB.
 */
export const maxCachedMaps = 4;
export const maxCachedBytes = 48 * 1024 * 1024;
const lookups = new Map<string, SourceMapLookup>();

/** Maps one ingest batch may fetch and decode; cached maps are free. Bounds the work a batch can cause. */
export const maxMapLoadsPerBatch = 2;

export function sourceMapKey(appId: string, bundleSha256: string): string {
  return `sourcemaps/${appId}/${bundleSha256}.json`;
}

/** Drops a cached map, after a new upload for the same bundle. */
export function forgetSourceMap(appId: string, bundleSha256: string): void {
  lookups.delete(`${appId}:${bundleSha256}`);
}

/** Memory held by the cached lookups. */
export function cachedSourceMapBytes(): number {
  let total = 0;
  for (const lookup of lookups.values()) total += lookup.bytes;
  return total;
}

/**
 * The lookup for a bundle digest, or undefined when no usable map was uploaded or `budget` has no
 * loads left for a map that is not cached. Never throws.
 */
export async function sourceMapLookup(
  env: MapBindings,
  appId: string,
  bundleSha256: string,
  budget: { loads: number } = { loads: maxMapLoadsPerBatch },
): Promise<SourceMapLookup | undefined> {
  const cacheKey = `${appId}:${bundleSha256}`;
  const cached = lookups.get(cacheKey);
  if (cached) {
    // Re-insert to mark it most recently used.
    lookups.delete(cacheKey);
    lookups.set(cacheKey, cached);
    return cached;
  }
  if (budget.loads <= 0) return undefined;
  budget.loads -= 1;
  try {
    const row = await env.DB
      .prepare(`SELECT r2_key FROM source_maps WHERE app_id = ?1 AND bundle_sha256 = ?2`)
      .bind(appId, bundleSha256)
      .first<{ r2_key: string }>();
    if (!row) return undefined;
    const object = await env.ARTIFACTS.get(row.r2_key);
    if (!object) return undefined;
    const map = (await object.json()) as SourceMapV3;
    // Make room before decoding, so the cache and the new lookup never sit in the isolate together
    // above the budget. A map larger than the whole budget empties the cache and is not kept.
    const measured = measureSourceMap(map);
    if (!mappingsFit(measured, cloudLookupLimits)) return undefined;
    const { bytes } = measured;
    while (lookups.size > 0 && (lookups.size >= maxCachedMaps || cachedSourceMapBytes() + bytes > maxCachedBytes)) {
      lookups.delete(lookups.keys().next().value!);
    }
    const lookup = createLookup(map, cloudLookupLimits);
    if (lookup.bytes <= maxCachedBytes) lookups.set(cacheKey, lookup);
    return lookup;
  } catch {
    return undefined;
  }
}

/** Resolves Hermes frames with a map. Frames without a position or outside the map stay raw. */
export function symbolicateFrames(frames: CrashFrame[], lookup: SourceMapLookup | undefined): {
  frames: SymbolicatedFrame[];
  symbolicated: boolean;
} {
  let symbolicated = false;
  const result = frames.slice(0, crashLimits.maxFrames).map((frame): SymbolicatedFrame => {
    if (!lookup || frame.type !== "js" || frame.line === undefined || frame.column === undefined) return frame;
    const source = lookup.find(frame.line, frame.column);
    if (!source) return frame;
    symbolicated = true;
    return { ...frame, source };
  });
  return { frames: result, symbolicated };
}

/** The group id: the first 16 hex digits of the SHA-256 of the grouping key. */
export async function crashGroupId(kind: CrashKind, exceptionType: string | undefined, frames: SymbolicatedFrame[]): Promise<string> {
  return (await sha256Hex(groupingKey(kind, exceptionType, frames))).slice(0, 16);
}

/** The frame a person reads first: the top grouping frame, with its original position when known. */
export function culprit(frames: SymbolicatedFrame[]): string | null {
  const frame = groupingFrames(frames)[0];
  if (!frame) return null;
  if (frame.source) {
    const name = frameFunctionName(frame);
    return `${name} (${frame.source.file}:${frame.source.line})`;
  }
  return frameSignature(frame) ?? null;
}
