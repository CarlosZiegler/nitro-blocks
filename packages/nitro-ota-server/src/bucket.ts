export interface StoredObject {
  etag: string;
  size: number;
  httpMetadata?: { contentType?: string };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface OnlyIf {
  etagMatches?: string;
  etagDoesNotMatch?: string;
}

/** The subset of the R2 bucket binding this worker uses. */
export interface Bucket {
  get(key: string): Promise<StoredObject | null>;
  head(key: string): Promise<{ etag: string; size: number } | null>;
  put(
    key: string,
    value: Uint8Array | string,
    options?: { onlyIf?: OnlyIf; httpMetadata?: { contentType?: string } },
  ): Promise<{ etag: string; size: number } | null>;
}

export interface Env {
  OTA: Bucket;
  ADMIN_TOKEN: string;
  /** JSON object of keyId → raw Ed25519 public key, base64url. Required to publish. */
  TRUSTED_PUBLIC_KEYS?: string;
}

interface MemoryObject {
  etag: string;
  bytes: Uint8Array;
  contentType?: string;
}

export function createMemoryBucket(): Bucket {
  const objects = new Map<string, MemoryObject>();
  return {
    async get(key) {
      const stored = objects.get(key);
      if (!stored) return null;
      const bytes = stored.bytes.slice();
      return {
        etag: stored.etag,
        size: bytes.byteLength,
        httpMetadata: { contentType: stored.contentType },
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      };
    },
    async head(key) {
      const stored = objects.get(key);
      if (!stored) return null;
      return { etag: stored.etag, size: stored.bytes.byteLength };
    },
    async put(key, value, options) {
      const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value.slice();
      const etag = `"${await sha256Hex(bytes)}"`;
      const current = objects.get(key);
      const onlyIf = options?.onlyIf;
      if (onlyIf?.etagDoesNotMatch === "*" && current) return null;
      if (onlyIf?.etagMatches !== undefined && (!current || !sameEtag(onlyIf.etagMatches, current.etag))) {
        return null;
      }
      objects.set(key, { etag, bytes, contentType: options?.httpMetadata?.contentType });
      return { etag, size: bytes.byteLength };
    },
  };
}

export function sameEtag(left: string, right: string): boolean {
  return normalizeEtag(left) === normalizeEtag(right);
}

function normalizeEtag(value: string): string {
  return value.trim().replace(/^W\//, "").replaceAll('"', "");
}

export function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", copyBytes(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
