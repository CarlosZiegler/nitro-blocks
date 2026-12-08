import { deflateRawSync, inflateRawSync } from "node:zlib";

const localSignature = 0x04034b50;
const centralSignature = 0x02014b50;
const eocdSignature = 0x06054b50;
const zip64Marker = 0xffffffff;

const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[index] = value >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** Store-only writer used to build synthetic IPA and AAB fixtures. */
export function writeStoredZip(entries: ZipEntry[]): Uint8Array {
  return writeZip(entries, 0);
}

/** Deflate writer so tests can prove the reader does not trust local sizes alone. */
export function writeDeflatedZip(entries: ZipEntry[]): Uint8Array {
  return writeZip(entries, 8);
}

function writeZip(entries: ZipEntry[], method: 0 | 8): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.from(entry.data);
    const stored = method === 8 ? deflateRawSync(data) : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(localSignature, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, stored);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(centralSignature, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(method, 10);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(stored.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, name);
    offset += local.length + name.length + stored.length;
  }
  const directory = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(eocdSignature, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, eocd]);
}

export function readZipEntries(
  bytes: Uint8Array,
  accept: (name: string) => boolean = () => true,
): ZipEntry[] {
  const archive = Buffer.from(bytes);
  if (archive.length < 22 || archive.readUInt32LE(0) !== localSignature) {
    throw new Error("The file is not a zip archive.");
  }
  const eocd = findEocd(archive);
  const count = archive.readUInt16LE(eocd + 10);
  const directorySize = archive.readUInt32LE(eocd + 12);
  const directoryOffset = archive.readUInt32LE(eocd + 16);
  if (directoryOffset === zip64Marker || directorySize === zip64Marker) {
    throw new Error("ZIP64 archives are not supported.");
  }
  const entries: ZipEntry[] = [];
  let cursor = directoryOffset;
  const end = directoryOffset + directorySize;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > archive.length || archive.readUInt32LE(cursor) !== centralSignature) {
      throw new Error("The zip central directory is truncated.");
    }
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const crc = archive.readUInt32LE(cursor + 16);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const uncompressedSize = archive.readUInt32LE(cursor + 24);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    if (compressedSize === zip64Marker || uncompressedSize === zip64Marker || localOffset === zip64Marker) {
      throw new Error("ZIP64 archives are not supported.");
    }
    if (flags & 0x1) throw new Error("Encrypted zip entries are not supported.");
    const name = archive.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    cursor += 46 + nameLength + extraLength + commentLength;
    if (cursor > end) throw new Error("The zip central directory is truncated.");
    if (accept(name)) {
      entries.push({
        name,
        data: readLocal(archive, localOffset, method, compressedSize, uncompressedSize, crc),
      });
    }
  }
  return entries;
}

/** iOS store bytecode lives at Payload/<App>.app/main.hbc. */
export function isIosBytecode(name: string): boolean {
  return /^Payload\/[^/]+\.app\/main\.hbc$/.test(name);
}

/** Android release bytecode is the main.js asset inside the AAB. */
export function isAndroidBytecode(name: string): boolean {
  return name === "assets/main.js" || name === "base/assets/main.js" || name.endsWith("/assets/main.js");
}

function readLocal(
  archive: Buffer,
  offset: number,
  method: number,
  compressedSize: number,
  uncompressedSize: number,
  crc: number,
): Uint8Array {
  if (offset + 30 > archive.length || archive.readUInt32LE(offset) !== localSignature) {
    throw new Error("The zip local header is missing.");
  }
  const nameLength = archive.readUInt16LE(offset + 26);
  const extraLength = archive.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLength + extraLength;
  const end = start + compressedSize;
  if (end > archive.length) throw new Error("The zip entry is truncated.");
  const compressed = archive.subarray(start, end);
  const data =
    method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : undefined;
  if (!data) throw new Error(`Zip compression method ${method} is not supported.`);
  if (data.length !== uncompressedSize || crc32(data) !== crc) {
    throw new Error("The zip entry failed its checksum.");
  }
  return new Uint8Array(data);
}

function findEocd(archive: Buffer): number {
  const start = Math.max(0, archive.length - 22 - 65535);
  for (let offset = archive.length - 22; offset >= start; offset--) {
    if (archive.readUInt32LE(offset) === eocdSignature) return offset;
  }
  throw new Error("The archive has no central directory.");
}
