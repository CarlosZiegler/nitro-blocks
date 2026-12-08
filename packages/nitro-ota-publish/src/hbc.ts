import { sha256Hex } from "./bytes.ts";

/** Little-endian Hermes bytecode magic (`hbc::MAGIC`). */
export const HBC_MAGIC = 0x1f1903c103bc1fc6n;

const frameworkIdPattern = /^[0-9a-f]{64}$/;
const delimitedFrameworkId = /(?<![0-9a-fA-F])[0-9a-f]{64}(?![0-9a-fA-F])/g;

export function readHbcVersion(bytes: Uint8Array): number {
  if (bytes.byteLength < 12) throw new Error("Hermes bytecode is shorter than its header.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getBigUint64(0, true);
  if (magic !== HBC_MAGIC) throw new Error("The file is not Hermes bytecode.");
  return view.getUint32(8, true);
}

/**
 * The static-framework split embeds the framework id as a 64-character hex
 * string in the app bytecode. Use this legacy scan only without a descriptor.
 * Return an id only when the bytecode has one unambiguous, delimited match.
 */
export function findFrameworkId(bytes: Uint8Array): string | undefined {
  const buffer = Buffer.from(bytes);
  const matches = new Set([
    ...(buffer.toString("latin1").match(delimitedFrameworkId) ?? []),
    ...(buffer.toString("utf16le").match(delimitedFrameworkId) ?? []),
    ...(buffer.subarray(1).toString("utf16le").match(delimitedFrameworkId) ?? []),
  ]);
  return matches.size === 1 ? matches.values().next().value : undefined;
}

export function syntheticHbc(
  version: number,
  frameworkId: string,
  payload: Uint8Array = new Uint8Array(),
): Uint8Array {
  if (!frameworkIdPattern.test(frameworkId)) {
    throw new Error("frameworkId must be 64 hex characters.");
  }
  const header = Buffer.alloc(12);
  header.writeBigUInt64LE(HBC_MAGIC, 0);
  header.writeUInt32LE(version, 8);
  const id = Buffer.from(frameworkId + "\0", "utf8");
  return Buffer.concat([header, id, Buffer.from(payload)]);
}

export function hbcSha256(bytes: Uint8Array): { sha256: string; size: number } {
  return { sha256: sha256Hex(bytes), size: bytes.byteLength };
}
