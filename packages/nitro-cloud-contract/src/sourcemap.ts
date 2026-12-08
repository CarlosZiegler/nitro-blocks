import { z } from "zod";
import { appId, platform, sha256, uuidV7 } from "./ids.ts";

/**
 * Source maps for Release Hermes bytecode.
 *
 * A Release bundle is compiled with `hermesc -O -g0`, so a JavaScript frame reads
 * `address at main.hbc:1:<bytecode offset>`. hermesc writes a map from bytecode offsets to the
 * bundled `main.js`; Rolldown writes maps from `main.js` to the TypeScript sources. hermesc does not
 * compose them (`-source-map` is ignored for the output), so `composeSourceMaps` does it, and the
 * Cloud stores one map per bundle SHA-256.
 */
export interface SourceMapV3 {
  version: 3;
  file?: string;
  sourceRoot?: string;
  sources: (string | null)[];
  names?: string[];
  mappings: string;
  sourcesContent?: (string | null)[];
}

/** An index map: Rolldown chunk maps placed at line offsets inside one generated file. */
export interface IndexSourceMap {
  version: 3;
  file?: string;
  sections: { offset: { line: number; column: number }; map: SourceMapV3 }[];
}

/** One decoded mapping: generated column, then source index, line, column and name index (all 0-based). */
export type Segment = [number] | [number, number, number, number] | [number, number, number, number, number];

const base64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const base64Values = new Int8Array(128).fill(-1);
for (let index = 0; index < base64.length; index += 1) base64Values[base64.charCodeAt(index)] = index;

/** Decodes the `mappings` field into one array of segments per generated line. */
export function decodeMappings(mappings: string): Segment[][] {
  const lines: Segment[][] = [];
  let line: Segment[] = [];
  let column = 0;
  let source = 0;
  let sourceLine = 0;
  let sourceColumn = 0;
  let name = 0;
  let fields: number[] = [];
  let value = 0;
  let shift = 0;
  const finishSegment = () => {
    if (fields.length === 0) return;
    column += fields[0]!;
    if (fields.length >= 4) {
      source += fields[1]!;
      sourceLine += fields[2]!;
      sourceColumn += fields[3]!;
      if (fields.length >= 5) {
        name += fields[4]!;
        line.push([column, source, sourceLine, sourceColumn, name]);
      } else {
        line.push([column, source, sourceLine, sourceColumn]);
      }
    } else {
      line.push([column]);
    }
    fields = [];
  };
  for (let index = 0; index < mappings.length; index += 1) {
    const code = mappings.charCodeAt(index);
    if (code === 59 /* ; */) {
      finishSegment();
      lines.push(line);
      line = [];
      column = 0;
      continue;
    }
    if (code === 44 /* , */) {
      finishSegment();
      continue;
    }
    const digit = code < 128 ? base64Values[code]! : -1;
    if (digit < 0) throw new Error(`Invalid source map mappings at ${index}.`);
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    fields.push(value & 1 ? -(value >>> 1) : value >>> 1);
    value = 0;
    shift = 0;
  }
  finishSegment();
  lines.push(line);
  return lines;
}

function encodeValue(value: number): string {
  let vlq = value < 0 ? (-value << 1) | 1 : value << 1;
  let result = "";
  do {
    let digit = vlq & 31;
    vlq >>>= 5;
    if (vlq > 0) digit |= 32;
    result += base64[digit];
  } while (vlq > 0);
  return result;
}

/** Encodes segments per line back into a `mappings` string. Segments must be sorted by column. */
export function encodeMappings(lines: Segment[][]): string {
  let source = 0;
  let sourceLine = 0;
  let sourceColumn = 0;
  let name = 0;
  const out: string[] = [];
  for (const line of lines) {
    let column = 0;
    const parts: string[] = [];
    for (const segment of line) {
      let part = encodeValue(segment[0] - column);
      column = segment[0];
      if (segment.length >= 4) {
        part += encodeValue(segment[1]! - source) + encodeValue(segment[2]! - sourceLine) + encodeValue(segment[3]! - sourceColumn);
        source = segment[1]!;
        sourceLine = segment[2]!;
        sourceColumn = segment[3]!;
        if (segment.length === 5) {
          part += encodeValue(segment[4]! - name);
          name = segment[4]!;
        }
      }
      parts.push(part);
    }
    out.push(parts.join(","));
  }
  return out.join(";");
}

/** Flattens an index map into a regular map. Sections are expected in order and not to overlap. */
export function flattenIndexMap(index: IndexSourceMap): SourceMapV3 {
  const sources: string[] = [];
  const names: string[] = [];
  const sourceIds = new Map<string, number>();
  const nameIds = new Map<string, number>();
  const lines: Segment[][] = [];
  const intern = (table: string[], ids: Map<string, number>, value: string) => {
    let id = ids.get(value);
    if (id === undefined) {
      id = table.length;
      table.push(value);
      ids.set(value, id);
    }
    return id;
  };
  for (const { offset, map } of index.sections) {
    const decoded = decodeMappings(map.mappings);
    const root = map.sourceRoot ? map.sourceRoot.replace(/\/?$/, "/") : "";
    decoded.forEach((segments, lineIndex) => {
      const target = offset.line + lineIndex;
      while (lines.length <= target) lines.push([]);
      const shift = lineIndex === 0 ? offset.column : 0;
      for (const segment of segments) {
        if (segment.length === 1) continue;
        const sourceName = map.sources[segment[1]];
        if (sourceName == null) continue;
        const source = intern(sources, sourceIds, root + sourceName);
        const mapped: Segment =
          segment.length === 5 && map.names?.[segment[4]] !== undefined
            ? [segment[0] + shift, source, segment[2], segment[3], intern(names, nameIds, map.names[segment[4]]!)]
            : [segment[0] + shift, source, segment[2], segment[3]];
        lines[target]!.push(mapped);
      }
    });
  }
  for (const line of lines) line.sort((a, b) => a[0] - b[0]);
  return { version: 3, ...(index.file ? { file: index.file } : {}), sources, names, mappings: encodeMappings(lines) };
}

export interface OriginalPosition {
  /** Source path as written in the map. */
  file: string;
  /** 1-based line. */
  line: number;
  /** 0-based column. */
  column: number;
  name?: string;
}

export interface SourceMapLookup {
  /** `line` is 1-based and `column` 0-based, as printed by Hermes. */
  find(line: number, column: number): OriginalPosition | undefined;
  /** Approximate memory held by the decoded mappings, for caches. */
  readonly bytes: number;
}

/** Most mappings accepted in one map: the decoded lookup holds 20 bytes per segment. */
export const maxSourceMapSegments = 2_000_000;

/**
 * Most generated lines accepted in one map: the decoded lookup holds 4 bytes per line, mapped or not.
 * A `-g0` bytecode map puts its offsets on a handful of lines.
 */
export const maxSourceMapLines = 1_000_000;

/** Limits a lookup enforces before it allocates; a lookup without them decodes any valid map. */
export interface LookupLimits {
  maxLines?: number;
  maxSegments?: number;
}

/** The Cloud's limits on a stored map, enforced on upload and again before decoding one. */
export const cloudLookupLimits: Required<LookupLimits> = { maxLines: maxSourceMapLines, maxSegments: maxSourceMapSegments };

/** Approximate retained size of a string in a JavaScript engine: a header and up to two bytes per unit. */
function stringBytes(values: readonly (string | null)[] | undefined): number {
  let total = 0;
  for (const value of values ?? []) total += 24 + 2 * (value?.length ?? 0);
  return total;
}

/**
 * Validates a map's mappings and measures what its lookup would hold, without decoding: the line and
 * segment tables and the `sources` and `names` it keeps. Throws on invalid mappings.
 */
export function measureSourceMap(map: Pick<SourceMapV3, "mappings" | "sources" | "names">): {
  lines: number;
  segments: number;
  bytes: number;
} {
  const { lines, segments } = countMappings(map.mappings);
  return { lines, segments, bytes: (lines + 1) * 4 + segments * 20 + stringBytes(map.sources) + stringBytes(map.names) };
}

/** Whether measured mappings stay within `limits`. */
export function mappingsFit(counts: { lines: number; segments: number }, limits: LookupLimits = cloudLookupLimits): boolean {
  return counts.lines <= (limits.maxLines ?? Infinity) && counts.segments <= (limits.maxSegments ?? Infinity);
}

/** Decoded mappings, five 32-bit integers per segment, without one JavaScript array per segment. */
interface CompactMappings {
  /** Index of each generated line's first segment in `segments`, plus a final end index. */
  lineStarts: Uint32Array;
  /** Generated column, source, original line, original column, name; -1 for an absent field. */
  segments: Int32Array;
}

/**
 * Validates `mappings` and counts its segments without decoding them into memory. Throws on an
 * invalid character or a truncated value.
 */
export function countMappings(mappings: string): { lines: number; segments: number } {
  let lines = 1;
  let segments = 0;
  let open = false;
  let pending = false;
  for (let index = 0; index < mappings.length; index += 1) {
    const code = mappings.charCodeAt(index);
    if (code === 59 /* ; */ || code === 44 /* , */) {
      if (pending) throw new Error(`Invalid source map mappings at ${index}.`);
      if (open) segments += 1;
      open = false;
      if (code === 59) lines += 1;
      continue;
    }
    const digit = code < 128 ? base64Values[code]! : -1;
    if (digit < 0) throw new Error(`Invalid source map mappings at ${index}.`);
    open = true;
    pending = (digit & 32) !== 0;
  }
  if (pending) throw new Error("Invalid source map mappings at the end.");
  if (open) segments += 1;
  return { lines, segments };
}

function decodeCompact(mappings: string, limits: LookupLimits): CompactMappings {
  const { lines, segments: count } = countMappings(mappings);
  if (!mappingsFit({ lines, segments: count }, limits)) throw new Error("The source map has more lines or mappings than allowed.");
  const lineStarts = new Uint32Array(lines + 1);
  const segments = new Int32Array(count * 5);
  let line = 0;
  let written = 0;
  let column = 0;
  let source = 0;
  let sourceLine = 0;
  let sourceColumn = 0;
  let name = 0;
  const fields = [0, 0, 0, 0, 0];
  let fieldCount = 0;
  let value = 0;
  let shift = 0;
  const finishSegment = () => {
    if (fieldCount === 0) return;
    const at = written * 5;
    column += fields[0]!;
    segments[at] = column;
    if (fieldCount >= 4) {
      source += fields[1]!;
      sourceLine += fields[2]!;
      sourceColumn += fields[3]!;
      segments[at + 1] = source;
      segments[at + 2] = sourceLine;
      segments[at + 3] = sourceColumn;
      if (fieldCount >= 5) name += fields[4]!;
      segments[at + 4] = fieldCount >= 5 ? name : -1;
    } else {
      segments.fill(-1, at + 1, at + 5);
    }
    written += 1;
    fieldCount = 0;
  };
  for (let index = 0; index < mappings.length; index += 1) {
    const code = mappings.charCodeAt(index);
    if (code === 59 /* ; */) {
      finishSegment();
      line += 1;
      lineStarts[line] = written;
      column = 0;
      continue;
    }
    if (code === 44 /* , */) {
      finishSegment();
      continue;
    }
    const digit = base64Values[code]!;
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    if (fieldCount < 5) fields[fieldCount] = value & 1 ? -(value >>> 1) : value >>> 1;
    fieldCount += 1;
    value = 0;
    shift = 0;
  }
  finishSegment();
  lineStarts[lines] = written;
  return { lineStarts, segments };
}

/**
 * Builds a lookup that returns the mapping of the segment covering the generated position: the last
 * one at or before it on the same line. A one-field segment marks unmapped generated code, so a
 * position inside it has no original position.
 *
 * `limits` are checked before anything is allocated; without them any valid map decodes, as when
 * nitro-ship composes the bundler's uncomposed map locally.
 */
export function createLookup(map: SourceMapV3, limits: LookupLimits = {}): SourceMapLookup {
  const { lineStarts, segments } = decodeCompact(map.mappings, limits);
  const sources = map.sources;
  const names = map.names;
  const root = map.sourceRoot ? map.sourceRoot.replace(/\/?$/, "/") : "";
  return {
    // The tables plus the sources and names the closure keeps alive.
    bytes: lineStarts.byteLength + segments.byteLength + stringBytes(sources) + stringBytes(names),
    find(line, column) {
      if (line < 1 || line >= lineStarts.length) return undefined;
      let low = lineStarts[line - 1]!;
      let high = lineStarts[line]! - 1;
      let found = -1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        if (segments[middle * 5]! <= column) {
          found = middle;
          low = middle + 1;
        } else {
          high = middle - 1;
        }
      }
      if (found < 0) return undefined;
      const at = found * 5;
      const sourceIndex = segments[at + 1]!;
      if (sourceIndex < 0) return undefined;
      const file = sources[sourceIndex];
      if (file == null) return undefined;
      const nameIndex = segments[at + 4]!;
      const name = nameIndex >= 0 ? names?.[nameIndex] : undefined;
      return { file: root + file, line: segments[at + 2]! + 1, column: segments[at + 3]!, ...(name ? { name } : {}) };
    },
  };
}

const identifierName = /^[A-Za-z_$][A-Za-z0-9_$.]{0,199}$/;

/**
 * Composes a map from bytecode offsets to `main.js` (hermesc) with a map from `main.js` to the
 * sources (Rolldown). Segments that land in generated wrapper code are dropped.
 */
export function composeSourceMaps(hermes: SourceMapV3, bundle: SourceMapV3): SourceMapV3 {
  const inner = createLookup(bundle);
  const sources: string[] = [];
  const names: string[] = [];
  const sourceIds = new Map<string, number>();
  const nameIds = new Map<string, number>();
  const intern = (table: string[], ids: Map<string, number>, value: string) => {
    let id = ids.get(value);
    if (id === undefined) {
      id = table.length;
      table.push(value);
      ids.set(value, id);
    }
    return id;
  };
  const lines = decodeMappings(hermes.mappings).map((segments) => {
    const out: Segment[] = [];
    for (const segment of segments) {
      if (segment.length === 1) continue;
      const original = inner.find(segment[2] + 1, segment[3]);
      if (!original) continue;
      const source = intern(sources, sourceIds, original.file);
      const hermesName = segment.length === 5 ? hermes.names?.[segment[4]] : undefined;
      // Transforms (the React Compiler) can record code text as a "name"; keep identifiers only.
      const name = [original.name, hermesName].find((value) => value !== undefined && identifierName.test(value));
      out.push(
        name === undefined
          ? [segment[0], source, original.line - 1, original.column]
          : [segment[0], source, original.line - 1, original.column, intern(names, nameIds, name)],
      );
    }
    return out;
  });
  return { version: 3, sources, names, mappings: encodeMappings(lines) };
}

/**
 * Rewrites source paths relative to the project root and drops anything outside of it to its
 * package-relative form. Absolute paths (with a user name) never leave the machine, and
 * `sourcesContent` is removed.
 */
export function relativizeSources(map: SourceMapV3, projectRoot: string): SourceMapV3 {
  const root = projectRoot.replace(/\\/g, "/").replace(/\/?$/, "/");
  const sources = map.sources.map((source) => {
    if (source == null) return null;
    let path = source.replace(/\\/g, "/").replace(/^file:\/\//, "");
    if (path.startsWith(root)) return path.slice(root.length);
    const modules = path.lastIndexOf("/node_modules/");
    if (modules >= 0) return path.slice(modules + 1);
    if (path.startsWith("/")) {
      path = path.split("/").slice(-2).join("/");
      return `external/${path}`;
    }
    return path.replace(/^(\.\.\/)+/, "");
  });
  const { sourcesContent: _content, ...rest } = map;
  return { ...rest, sources };
}

/**
 * Largest accepted source map upload, in bytes of JSON. The Cloud parses, validates and stores a map
 * within one Worker's memory, so this stays well below its 128 MB limit.
 */
export const maxSourceMapBytes = 16 * 1024 * 1024;

/** `PUT /v1/projects/{projectId}/sourcemaps/{bundleSha256}`: metadata sent with the map. */
export const sourceMapUpload = z.object({
  schema: z.literal(1),
  appId,
  platform,
  bundleSha256: sha256,
  /** The store build whose embedded bundle this is. */
  buildId: uuidV7.optional(),
  /** The OTA update whose bundle this is. */
  updateId: uuidV7.optional(),
  /** Bytecode offsets on line 1 (`-g0`), resolved to the TypeScript sources. */
  kind: z.literal("hermes-bytecode"),
  map: z.object({
    version: z.literal(3),
    sources: z.array(z.string().max(1000).nullable()).max(100_000),
    names: z.array(z.string().max(1000)).max(1_000_000).default([]),
    mappings: z.string(),
  }),
});
export type SourceMapUpload = z.infer<typeof sourceMapUpload>;

/** Whether an upload fits the Cloud's limits on JSON size, lines and mappings, so a client can skip it early. */
export function sourceMapFits(upload: SourceMapUpload): boolean {
  if (new TextEncoder().encode(JSON.stringify(upload)).byteLength > maxSourceMapBytes) return false;
  try {
    return mappingsFit(countMappings(upload.map.mappings));
  } catch {
    return false;
  }
}
