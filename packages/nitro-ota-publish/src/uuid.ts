import { randomBytes } from "node:crypto";

/** UUIDv7 (RFC 9562): 48-bit Unix time in milliseconds, version 7, variant 10. */
export function uuidv7(now = Date.now(), random: Uint8Array = randomBytes(10)): string {
  if (!Number.isInteger(now) || now < 0 || now > 0xff_ffff_ffff_ffff) {
    throw new Error("UUIDv7 time must be a non-negative millisecond timestamp.");
  }
  if (random.byteLength < 10) throw new Error("UUIDv7 needs 10 random bytes.");
  const bytes = new Uint8Array(16);
  const time = BigInt(now);
  bytes[0] = Number((time >> 40n) & 0xffn);
  bytes[1] = Number((time >> 32n) & 0xffn);
  bytes[2] = Number((time >> 24n) & 0xffn);
  bytes[3] = Number((time >> 16n) & 0xffn);
  bytes[4] = Number((time >> 8n) & 0xffn);
  bytes[5] = Number(time & 0xffn);
  bytes[6] = (random[0]! & 0x0f) | 0x70;
  bytes[7] = random[1]!;
  bytes[8] = (random[2]! & 0x3f) | 0x80;
  bytes[9] = random[3]!;
  bytes.set(random.subarray(4, 10), 10);
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const uuidV7Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
