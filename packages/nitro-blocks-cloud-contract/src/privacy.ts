/** Retention applied by the Cloud's scheduled cleanup. */
export const retention = {
  /** Raw events, sessions and per-install rows. */
  detailDays: 14,
  /** Daily aggregates used by charts and funnels beyond the detail window. */
  aggregateDays: 90,
} as const;

const encoder = new TextEncoder();

/**
 * Pseudonymizes an install id: HMAC-SHA256(salt, appId + ":" + installId), hex.
 *
 * The raw install id is never stored. The salt is a server secret, so a leaked database cannot be
 * joined with the OTA server's cohort input (which uses its own install id). Rotating the salt
 * starts every install over as new.
 */
export async function hashInstallId(salt: string, appId: string, installId: string): Promise<string> {
  if (salt.length < 16) throw new Error("The install hash salt must be at least 16 characters.");
  const key = await crypto.subtle.importKey("raw", encoder.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${appId}:${installId.toLowerCase()}`));
  return toHex(new Uint8Array(mac));
}

export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return toHex(new Uint8Array(digest));
}

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const patterns: [RegExp, string][] = [
  // Bearer tokens, API keys and Nitro Cloud tokens.
  [/\b(nct|nik)_[0-9a-z]{10,40}\b/g, "$1_[redacted]"],
  [/\b(Bearer|token|password|secret|apikey|api_key)(\s*[:=]\s*|\s+)\S+/gi, "$1$2[redacted]"],
  // E-mail addresses.
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  // Home directories on macOS and Linux.
  [/\/(Users|home)\/[^/\s]+/g, "~"],
  // Query strings carry install ids and signed parameters.
  [/(https?:\/\/[^\s?#]+)\?[^\s#]*/g, "$1?[query]"],
];

/**
 * Removes the obvious personal and secret values from a log line before it leaves the producer.
 * Producers also mask their own known secrets; this is the second layer.
 */
export function scrubText(value: string): string {
  let result = value;
  for (const [pattern, replacement] of patterns) result = result.replace(pattern, replacement);
  return result;
}

/** Keeps the last `maxBytes` of a log, scrubbed, cut at a line boundary. */
export function summarizeLog(text: string, maxBytes: number): string {
  const scrubbed = scrubText(text);
  const bytes = encoder.encode(scrubbed);
  if (bytes.byteLength <= maxBytes) return scrubbed;
  const tail = new TextDecoder().decode(bytes.subarray(bytes.byteLength - maxBytes + 64));
  const start = tail.indexOf("\n");
  return `[… earlier output omitted]\n${start >= 0 ? tail.slice(start + 1) : tail}`;
}
