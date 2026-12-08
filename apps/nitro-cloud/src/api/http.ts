/** Bindings and secrets the Worker reads. Secrets are optional so a missing one fails closed. */
export interface Env {
  DB: D1Database;
  ARTIFACTS: R2Bucket;
  INGEST_LIMITER?: RateLimit;
  INGEST_IP_LIMITER?: RateLimit;
  INGEST_KEY_LIMITER?: RateLimit;
  INGEST_EDGE_LIMITER?: RateLimit;
  ADMIN_GITHUB_IDS?: string;
  ARTIFACT_RETENTION_DAYS?: string;
  INSTALL_HASH_SALT?: string;
  OTA_ADMIN_TOKEN?: string;
  OTA_ADMIN_ORIGINS?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  DEV_LOGIN?: string;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    const headers: Record<string, string> = {};
    if (error.status === 401) headers["www-authenticate"] = "Bearer";
    if (error.status === 429) headers["retry-after"] = "60";
    return json(error.status, { error: error.message }, headers);
  }
  console.error("nitro-cloud: unexpected request error");
  return json(500, { error: "Internal error." });
}

/** Reads a JSON body up to `limit` bytes without trusting Content-Length. */
export async function readJson(request: Request, limit: number): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) throw new HttpError(413, `The body is larger than ${limit} bytes.`);
  if (!request.body) throw new HttpError(400, "Expected a JSON body.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new HttpError(413, `The body is larger than ${limit} bytes.`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, "The body is not valid JSON.");
  }
}

export function nowIso(now = Date.now()): string {
  return new Date(now).toISOString();
}

export function daysAgo(days: number, now = Date.now()): string {
  return new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
}

export function isLoopback(url: URL): boolean {
  return url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]";
}
