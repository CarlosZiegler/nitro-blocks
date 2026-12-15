import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  composeSourceMaps,
  flattenIndexMap,
  relativizeSources,
  type IndexSourceMap,
  type SourceMapV3,
} from "nitro-blocks-cloud-contract";
import { hasErrorCode } from "../core/errors.ts";

/** Variable read by the NitroUI release bundler: where it keeps the maps of the bytecode it writes. */
export const sourceMapDirectoryEnv = "NITRO_UI_SOURCE_MAP_DIR";

/**
 * Composes the maps the bundler kept for one bytecode file into a single map from bytecode offsets
 * to the app's sources, with paths relative to `root` and no source contents. Returns undefined when
 * the bundler kept no maps (an older NitroUI, or a build outside nitro-ship).
 */
export async function composeBytecodeSourceMap(
  directory: string,
  sha256: string,
  root: string,
): Promise<SourceMapV3 | undefined> {
  try {
    const hermes = JSON.parse(await readFile(join(directory, `${sha256}.hbc.map`), "utf8")) as SourceMapV3;
    const bundle = JSON.parse(await readFile(join(directory, `${sha256}.js.map`), "utf8")) as IndexSourceMap | SourceMapV3;
    const flat = "sections" in bundle ? flattenIndexMap(bundle) : bundle;
    return relativizeSources(composeSourceMaps(hermes, flat), root);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return undefined;
    throw error;
  }
}
