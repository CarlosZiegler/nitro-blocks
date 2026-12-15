import { z } from "zod";

/**
 * Identifier formats shared by every producer.
 *
 * Client-born IDs (builds, submissions, updates, sessions, events) are UUIDv7 so that a retry
 * after a timeout reuses the same row instead of creating a second one. Server-born IDs carry a
 * short prefix so that a pasted value says what it is.
 */
export const uuidV7Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const sha256Pattern = /^[0-9a-f]{64}$/;
export const slugPattern = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** iOS bundle identifier or Android application id. */
export const appIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
/** OTA channel names, as accepted by nitro-ota-server. */
export const channelPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const uuidV7 = z.string().toLowerCase().regex(uuidV7Pattern, "expected a lowercase UUIDv7");
export const installId = z.string().toLowerCase().regex(uuidPattern, "expected a random UUID");
export const sha256 = z.string().regex(sha256Pattern, "expected a lowercase SHA-256 hex digest");
export const appId = z.string().regex(appIdPattern, "expected a bundle or application id");
export const channel = z.string().regex(channelPattern, "expected an OTA channel name");
export const platform = z.enum(["ios", "android"]);
export type Platform = z.infer<typeof platform>;

/** Prefixes for IDs that the Cloud creates. */
export const idPrefix = {
  organization: "org_",
  project: "prj_",
  app: "app_",
  artifact: "art_",
  token: "nct_",
  ingestKey: "nik_",
  user: "usr_",
} as const;

export const prefixedId = (prefix: string) =>
  z.string().regex(new RegExp(`^${prefix}[0-9a-z]{10,40}$`), `expected an id starting with ${prefix}`);

export const projectId = prefixedId(idPrefix.project);
export const ingestKey = prefixedId(idPrefix.ingestKey);

/** UUIDv7 (RFC 9562): 48-bit Unix time in milliseconds, version 7, variant 10. */
export function uuidv7(now = Date.now(), random: Uint8Array = randomBytes(10)): string {
  if (!Number.isInteger(now) || now < 0 || now > 0xff_ffff_ffff_ffff) {
    throw new Error("UUIDv7 time must be a non-negative millisecond timestamp.");
  }
  const bytes = new Uint8Array(16);
  let time = now;
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = (random[0]! & 0x0f) | 0x70;
  bytes[7] = random[1]!;
  bytes[8] = (random[2]! & 0x3f) | 0x80;
  bytes[9] = random[3]!;
  bytes.set(random.subarray(4, 10), 10);
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A random lowercase base-36 id with the given prefix, for server-born records. */
export function prefixed(prefix: string, length = 20): string {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  // 252 is the largest multiple of 36 below 256, so the modulo is unbiased.
  let value = "";
  while (value.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < 252 && value.length < length) value += alphabet[byte % 36];
    }
  }
  return prefix + value;
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}
