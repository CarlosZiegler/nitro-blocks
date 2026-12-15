/**
 * Redirects alternate hosts before serving assets. Static assets on Workers answer requests with
 * the whole file, and Safari on iOS will not play a video without `206 Partial Content`
 * responses. Only /videos/* needs special handling after the host check.
 *
 * The assets response carries no `Content-Length`, so the sizes come from
 * `/videos/manifest.json`, written at build time by `scripts/assets.mjs`. The requested
 * bytes are streamed; no clip is held in memory.
 */

interface Env {
  CANONICAL_ORIGIN?: string;
  ASSETS: { fetch(input: Request | string): Promise<Response> };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

/** Workers runtime stream that gives the response a fixed `Content-Length`. */
declare const FixedLengthStream: new (length: number) => TransformStream<Uint8Array, Uint8Array>;

type Range = { start: number; end: number };

/**
 * Parses a `Range` header for a representation of `size` bytes (RFC 9110 §14.1.1, §14.2).
 * Returns null when the header should be ignored and the whole file served (other units,
 * malformed values, several ranges, empty files) and "unsatisfiable" for a 416.
 */
export function parseRange(header: string, size: number): Range | "unsatisfiable" | null {
  if (size <= 0) return null;
  const unit = /^\s*bytes\s*=(.*)$/i.exec(header);
  if (!unit) return null;
  const specs = (unit[1] ?? "")
    .split(",")
    .map((spec) => spec.trim())
    .filter(Boolean);
  if (specs.length !== 1) return null;
  const match = /^(\d*)-(\d*)$/.exec(specs[0]!);
  if (!match) return null;
  const [, first = "", last = ""] = match;
  if (first === "" && last === "") return null;
  if (first === "") {
    const suffix = Number(last);
    if (suffix === 0) return "unsatisfiable";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  if (last !== "" && Number(last) < start) return null;
  if (start >= size) return "unsatisfiable";
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  return { start, end };
}

/**
 * Reads an `If-Match` / `If-None-Match` value (RFC 9110 §8.8.3, §13.1.1): `*` only as the whole
 * field, otherwise the quoted entity tags, so a comma inside a tag never splits it.
 */
function entityTags(header: string): "*" | string[] {
  if (header.trim() === "*") return "*";
  return [...header.matchAll(/(?:W\/)?"[^"]*"/g)].map((match) => match[0]);
}

const opaque = (tag: string) => tag.replace(/^W\//, "");

/**
 * Evaluates `If-Match` and `If-None-Match` (RFC 9110 §13.2.2) against the current ETag.
 * Returns the status to answer with instead of the content, or null to continue.
 */
export function preconditionStatus(
  headers: Headers,
  etag: string | null,
  method: string,
): 412 | 304 | null {
  const ifMatch = headers.get("If-Match");
  if (ifMatch !== null) {
    const tags = entityTags(ifMatch);
    // Strong comparison: weak tags never match.
    const matches =
      tags === "*" || (etag !== null && !etag.startsWith("W/") && tags.includes(etag));
    if (!matches) return 412;
  }
  const ifNoneMatch = headers.get("If-None-Match");
  if (ifNoneMatch !== null) {
    const tags = entityTags(ifNoneMatch);
    // Weak comparison.
    const matches =
      tags === "*" || (etag !== null && tags.some((tag) => opaque(tag) === opaque(etag)));
    if (matches) return method === "GET" || method === "HEAD" ? 304 : 412;
  }
  return null;
}

/** Passes bytes `start..end` (inclusive) of a stream through and stops reading after `end`. */
function sliceStream(body: ReadableStream<Uint8Array>, { start, end }: Range) {
  let offset = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const chunkStart = offset;
        offset += chunk.byteLength;
        if (offset > start && chunkStart <= end) {
          controller.enqueue(
            chunk.subarray(
              Math.max(0, start - chunkStart),
              Math.min(chunk.byteLength, end + 1 - chunkStart),
            ),
          );
        }
        if (offset > end) controller.terminate();
      },
    }),
  );
}

let manifest: Record<string, number> | undefined;

/**
 * Byte sizes of the deployed videos. Only a parsed manifest is cached, never a pending promise,
 * so a cancelled request cannot leave later requests waiting on its fetch; concurrent requests on
 * a cold isolate each fetch it.
 */
async function videoSizes(env: Env, url: string): Promise<Record<string, number>> {
  if (manifest) return manifest;
  try {
    const response = await env.ASSETS.fetch(new URL("/videos/manifest.json", url).toString());
    if (!response.ok) return {};
    manifest = (await response.json()) as Record<string, number>;
    return manifest;
  } catch {
    return {};
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (env.CANONICAL_ORIGIN) {
      const canonical = new URL(env.CANONICAL_ORIGIN);
      if (url.host !== canonical.host) {
        return Response.redirect(canonical.origin + url.pathname + url.search, 301);
      }
    }
    if (!url.pathname.startsWith("/videos/")) return env.ASSETS.fetch(request);

    const name = url.pathname.split("/").pop() ?? "";
    const isVideo = name.endsWith(".mp4") || name.endsWith(".webm");
    const size = isVideo ? (await videoSizes(env, request.url))[name] : undefined;

    // The Worker evaluates the preconditions itself, in RFC 9110 order, so the assets layer
    // must not answer them first.
    const plain = new Request(request);
    for (const header of ["Range", "If-Match", "If-None-Match", "If-Range"])
      plain.headers.delete(header);
    const response = await env.ASSETS.fetch(plain);
    const headers = new Headers(response.headers);
    // Only clips with a known size are served partially, so only they advertise byte ranges.
    if (size !== undefined) headers.set("Accept-Ranges", "bytes");
    if (response.status !== 200 || (request.method !== "GET" && request.method !== "HEAD")) {
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    const etag = response.headers.get("ETag");
    const precondition = preconditionStatus(request.headers, etag, request.method);
    if (precondition !== null) {
      await response.body?.cancel();
      headers.delete("Content-Type");
      headers.delete("Content-Length");
      return new Response(null, { status: precondition, headers });
    }

    const range = request.headers.get("Range");
    const ifRange = request.headers.get("If-Range");
    // If-Range needs a strong match; a date or a stale tag means the whole file.
    const rangeAllowed =
      ifRange === null || (etag !== null && !etag.startsWith("W/") && ifRange.trim() === etag);
    const parsed =
      range === null ||
      size === undefined ||
      request.method !== "GET" ||
      !rangeAllowed ||
      !response.body
        ? null
        : parseRange(range, size);
    if (parsed === null || size === undefined || !response.body) {
      return new Response(response.body, { status: 200, headers });
    }
    if (parsed === "unsatisfiable") {
      await response.body.cancel();
      headers.delete("Content-Type");
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }

    const length = parsed.end - parsed.start + 1;
    const fixed = new FixedLengthStream(length);
    ctx.waitUntil(
      sliceStream(response.body, parsed)
        .pipeTo(fixed.writable)
        .catch(() => {}),
    );
    headers.set("Content-Range", `bytes ${parsed.start}-${parsed.end}/${size}`);
    return new Response(fixed.readable, { status: 206, headers });
  },
};
