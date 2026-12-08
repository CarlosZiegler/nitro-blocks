import { copyBytes, type Bucket, type Env, sameEtag, sha256Hex } from "./bucket.ts";
import { cohortBucket, inRollout } from "./cohort.ts";

export { createMemoryBucket, type Bucket, type Env } from "./bucket.ts";
export { cohortBucket } from "./cohort.ts";

const hex64 = /^[0-9a-f]{64}$/;
const channelPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const appIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxBlobBytes = 20 * 1024 * 1024;
const maxJsonBytes = 64 * 1024;

interface Release {
  sequence: number;
  updateId: string;
  runtimeFingerprint: string;
  rollout: number;
  createdAt: string;
  expiresAt: string;
  envelopeRaw: string;
}

interface ChannelState {
  schema: 1;
  appId: string;
  platform: "ios" | "android";
  channel: string;
  releases: Release[];
}

interface CheckedManifest {
  appId: string;
  platform: "ios" | "android";
  channel: string;
  runtimeFingerprint: string;
  sequence: number;
  updateId: string;
  createdAt: string;
  expiresAt: string;
  sha256: string;
  size: number;
  rollback?: { to: string };
}

export interface HandleOptions {
  now?: Date;
}

export async function handle(request: Request, env: Env, options: HandleOptions = {}): Promise<Response> {
  const now = options.now ?? new Date();
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "v1") return json(404, { error: "Not found." });

  if (parts[1] === "blobs" && parts.length === 3 && request.method === "GET") {
    return getBlob(env.OTA, parts[2]!);
  }
  if (parts[1] === "admin") return admin(request, env, parts.slice(2), now);
  if (parts.length === 5 && parts[4] === "latest" && request.method === "GET") {
    return latest(env.OTA, url, parts[1]!, parts[2]!, parts[3]!, now);
  }
  return json(404, { error: "Not found." });
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};

async function admin(request: Request, env: Env, parts: string[], now: Date): Promise<Response> {
  if (!(await authorized(request, env.ADMIN_TOKEN))) return json(401, { error: "Unauthorized." });
  if (parts[0] === "blobs" && parts.length === 2 && request.method === "PUT") {
    return putBlob(env.OTA, parts[1]!, request);
  }
  if (parts[0] === "envelopes" && parts.length === 4 && request.method === "PUT") {
    return putEnvelope(env.OTA, parts[1]!, parts[2]!, parts[3]!, request);
  }
  if (parts[0] === "channels" && parts.length === 4 && request.method === "GET") {
    return getChannel(env.OTA, parts[1]!, parts[2]!, parts[3]!);
  }
  if (parts[0] === "channels" && parts.length === 5 && parts[4] === "promote" && request.method === "POST") {
    return promote(env, parts[1]!, parts[2]!, parts[3]!, request, now);
  }
  return json(404, { error: "Not found." });
}

async function latest(
  bucket: Bucket,
  url: URL,
  appId: string,
  platform: string,
  channel: string,
  now: Date,
): Promise<Response> {
  if (!validScope(appId, platform, channel)) return json(404, { error: "Not found." });
  const fingerprint = url.searchParams.get("fingerprint") ?? "";
  const install = url.searchParams.get("install") ?? "";
  if (!hex64.test(fingerprint) || !install || install.length > 200 || /[\r\n]/.test(install)) {
    return json(400, { error: "fingerprint and install are required." });
  }
  const state = await readChannel(bucket, appId, platform, channel);
  if (!state) return noContent();
  const cohort = await cohortBucket(install);
  const eligible = state.releases.filter(
    (release) =>
      release.runtimeFingerprint === fingerprint &&
      Date.parse(release.expiresAt) > now.getTime() &&
      inRollout(cohort, release.rollout),
  );
  if (eligible.length === 0) return noContent();
  eligible.sort((left, right) => right.sequence - left.sequence);
  return new Response(eligible[0]!.envelopeRaw, {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-cache" },
  });
}

async function getBlob(bucket: Bucket, sha256: string): Promise<Response> {
  if (!hex64.test(sha256)) return json(404, { error: "Not found." });
  const object = await bucket.get(blobKey(sha256));
  if (!object) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(await object.arrayBuffer(), {
    status: 200,
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
      etag: object.etag,
    },
  });
}

async function putBlob(bucket: Bucket, sha256: string, request: Request): Promise<Response> {
  if (!hex64.test(sha256)) return json(400, { error: "The blob name must be a sha256 hex digest." });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBlobBytes) return json(413, { error: "The blob is larger than 20 MiB." });
  if ((await sha256Hex(bytes)) !== sha256) {
    return json(400, { error: "The body does not match the sha256 in the path." });
  }
  const existing = await bucket.get(blobKey(sha256));
  if (existing) {
    const current = new Uint8Array(await existing.arrayBuffer());
    if (equalBytes(current, bytes)) return json(200, { sha256, size: bytes.byteLength });
    return json(409, { error: "A different blob is already stored for this sha256." });
  }
  await bucket.put(blobKey(sha256), bytes, {
    httpMetadata: { contentType: request.headers.get("content-type") ?? "application/octet-stream" },
  });
  return json(201, { sha256, size: bytes.byteLength });
}

async function putEnvelope(
  bucket: Bucket,
  appId: string,
  platform: string,
  updateId: string,
  request: Request,
): Promise<Response> {
  if (!validScope(appId, platform, "production") || !uuidV7.test(updateId)) {
    return json(400, { error: "The envelope path is not a valid app, platform, and update id." });
  }
  const raw = await request.text();
  if (raw.length > maxJsonBytes) return json(413, { error: "The envelope is too large." });
  const envelope = parseEnvelope(raw);
  if (!envelope) return json(400, { error: "The envelope must contain manifest, keyId, alg, and sig." });
  const key = envelopeKey(appId, platform, updateId);
  const existing = await bucket.get(key);
  if (existing) {
    const current = new TextDecoder().decode(await existing.arrayBuffer());
    if (current === raw) return json(200, { updateId });
    return json(409, { error: "A different envelope is already stored for this update id." });
  }
  await bucket.put(key, raw, { httpMetadata: { contentType: "application/json" } });
  return json(201, { updateId });
}

async function getChannel(bucket: Bucket, appId: string, platform: string, channel: string): Promise<Response> {
  if (!validScope(appId, platform, channel)) return json(404, { error: "Not found." });
  const object = await bucket.get(channelKey(appId, platform, channel));
  if (!object) return json(404, { error: "No channel." });
  const state = parseState(new TextDecoder().decode(await object.arrayBuffer()));
  if (!state) return json(500, { error: "The channel record is unreadable." });
  const sequence = state.releases.reduce((max, release) => Math.max(max, release.sequence), 0);
  return json(200, { schema: 1, sequence, etag: object.etag, releases: state.releases }, object.etag);
}

async function promote(
  env: Env,
  appId: string,
  platform: string,
  channel: string,
  request: Request,
  now: Date,
): Promise<Response> {
  if (!validScope(appId, platform, channel)) {
    return json(400, { error: "The channel path is not valid." });
  }
  const ifMatch = request.headers.get("if-match");
  if (!ifMatch) return json(428, { error: "If-Match is required. Use * to create the channel." });
  const body = await readJson(request);
  if (!body) return json(400, { error: "Expected a JSON body." });
  const rollout = body.rollout;
  const updateId = body.updateId;
  const fingerprint = body.runtimeFingerprint;
  if (typeof updateId !== "string" || !uuidV7.test(updateId)) {
    return json(400, { error: "updateId must be a UUIDv7." });
  }
  if (typeof fingerprint !== "string" || !hex64.test(fingerprint)) {
    return json(400, { error: "runtimeFingerprint must be 64 hex characters." });
  }
  if (typeof rollout !== "number" || !Number.isInteger(rollout) || rollout < 0 || rollout > 100) {
    return json(400, { error: "rollout must be an integer from 0 to 100." });
  }
  const keys = trustedKeys(env.TRUSTED_PUBLIC_KEYS);
  if (!keys) return json(500, { error: "Set TRUSTED_PUBLIC_KEYS before publishing." });
  const stored = await env.OTA.get(envelopeKey(appId, platform, updateId));
  if (!stored) return json(400, { error: "Upload the signed envelope before promote." });
  const envelopeRaw = new TextDecoder().decode(await stored.arrayBuffer());
  const checked = await checkEnvelope(envelopeRaw, keys, now);
  if (typeof checked === "string") return json(400, { error: checked });
  if (
    checked.appId !== appId ||
    checked.platform !== platform ||
    checked.channel !== channel ||
    checked.updateId !== updateId ||
    checked.runtimeFingerprint !== fingerprint
  ) {
    return json(400, { error: "The manifest does not match the promote request." });
  }
  const blob = await env.OTA.head(blobKey(checked.sha256));
  if (!blob) return json(400, { error: "Upload the launch asset blob before promote." });
  if (blob.size !== checked.size) return json(400, { error: "Launch asset size does not match the stored blob." });

  const currentObject = await env.OTA.get(channelKey(appId, platform, channel));
  const current = currentObject
    ? parseState(new TextDecoder().decode(await currentObject.arrayBuffer()))
    : undefined;
  if (currentObject && !current) return json(500, { error: "The channel record is unreadable." });
  if (currentObject && !sameEtag(ifMatch, currentObject.etag)) {
    return json(412, { error: "The channel changed. Read it again and retry." });
  }
  if (!currentObject && ifMatch !== "*") {
    return json(412, { error: "The channel does not exist. Retry with If-Match: *." });
  }
  const sequence = current?.releases.reduce((max, release) => Math.max(max, release.sequence), 0) ?? 0;
  if (checked.sequence !== sequence + 1) {
    return json(409, { error: "sequence must be the next integer for this channel." });
  }
  const next: ChannelState = {
    schema: 1,
    appId,
    platform,
    channel,
    releases: [
      ...(current?.releases ?? []),
      {
        sequence: checked.sequence,
        updateId: checked.updateId,
        runtimeFingerprint: checked.runtimeFingerprint,
        rollout,
        createdAt: checked.createdAt,
        expiresAt: checked.expiresAt,
        envelopeRaw,
      },
    ],
  };
  const written = await env.OTA.put(channelKey(appId, platform, channel), JSON.stringify(next), {
    onlyIf: currentObject ? { etagMatches: currentObject.etag } : { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "application/json" },
  });
  if (!written) return json(412, { error: "The channel changed. Read it again and retry." });
  return json(200, { sequence: checked.sequence, etag: written.etag }, written.etag);
}

async function checkEnvelope(
  raw: string,
  keys: Record<string, string>,
  now: Date,
): Promise<CheckedManifest | string> {
  const envelope = parseEnvelope(raw);
  if (!envelope) return "The stored envelope is not valid JSON.";
  const publicKey = keys[envelope.keyId];
  if (!publicKey) return "The envelope key id is not pinned on this server.";
  let manifestBytes: Uint8Array;
  let signature: Uint8Array;
  let rawKey: Uint8Array;
  try {
    manifestBytes = fromBase64Url(envelope.manifest);
    signature = fromBase64Url(envelope.sig);
    rawKey = fromBase64Url(publicKey);
  } catch {
    return "The envelope encoding is not base64url.";
  }
  if (!(await verifyEd25519(rawKey, signature, manifestBytes))) {
    return "The envelope signature does not match the pinned key.";
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(manifestBytes));
  } catch {
    return "The signed manifest is not JSON.";
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "The signed manifest is not an object.";
  const record = parsed as Record<string, unknown>;
  if (record.schema !== 1) return "Only manifest schema 1 is accepted.";
  const launch = record.launchAsset as Record<string, unknown> | undefined;
  if (
    (record.platform !== "ios" && record.platform !== "android") ||
    typeof record.appId !== "string" ||
    typeof record.channel !== "string" ||
    typeof record.runtimeFingerprint !== "string" ||
    !hex64.test(record.runtimeFingerprint) ||
    typeof record.updateId !== "string" ||
    typeof record.sequence !== "number" ||
    !Number.isInteger(record.sequence) ||
    record.sequence < 1 ||
    typeof record.createdAt !== "string" ||
    typeof record.expiresAt !== "string" ||
    !launch ||
    launch.key !== "main" ||
    launch.contentType !== "application/vnd.hermes.hbc" ||
    typeof launch.sha256 !== "string" ||
    !hex64.test(launch.sha256) ||
    typeof launch.size !== "number" ||
    !Array.isArray(record.assets) ||
    record.assets.length !== 0
  ) {
    return "The signed manifest does not match schema 1.";
  }
  if (Date.parse(record.expiresAt) <= now.getTime()) return "The manifest is already expired.";
  return {
    appId: record.appId,
    platform: record.platform,
    channel: record.channel,
    runtimeFingerprint: record.runtimeFingerprint,
    sequence: record.sequence,
    updateId: record.updateId,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    sha256: launch.sha256,
    size: launch.size,
  };
}

async function verifyEd25519(publicKey: Uint8Array, signature: Uint8Array, data: Uint8Array): Promise<boolean> {
  if (publicKey.byteLength !== 32 || signature.byteLength !== 64) return false;
  const key = await crypto.subtle.importKey("raw", copyBytes(publicKey), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify({ name: "Ed25519" }, key, copyBytes(signature), copyBytes(data));
}

function trustedKeys(value: string | undefined): Record<string, string> | undefined {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    return parsed as Record<string, string>;
  } catch {
    return undefined;
  }
}

function parseEnvelope(raw: string): { manifest: string; keyId: string; alg: "ed25519"; sig: string } | undefined {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.manifest !== "string" ||
      typeof parsed.keyId !== "string" ||
      parsed.alg !== "ed25519" ||
      typeof parsed.sig !== "string"
    ) {
      return undefined;
    }
    return { manifest: parsed.manifest, keyId: parsed.keyId, alg: "ed25519", sig: parsed.sig };
  } catch {
    return undefined;
  }
}

async function readChannel(
  bucket: Bucket,
  appId: string,
  platform: string,
  channel: string,
): Promise<ChannelState | undefined> {
  const object = await bucket.get(channelKey(appId, platform, channel));
  if (!object) return undefined;
  return parseState(new TextDecoder().decode(await object.arrayBuffer()));
}

function parseState(raw: string): ChannelState | undefined {
  try {
    const parsed = JSON.parse(raw) as ChannelState;
    if (parsed.schema !== 1 || !Array.isArray(parsed.releases)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

async function readJson(request: Request): Promise<Record<string, unknown> | undefined> {
  const raw = await request.text();
  if (raw.length > maxJsonBytes) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    return parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

async function authorized(request: Request, token: string): Promise<boolean> {
  if (!token) return false;
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const presented = header.slice("Bearer ".length);
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(presented)),
    crypto.subtle.digest("SHA-256", encoder.encode(token)),
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index]! ^ b[index]!;
  return diff === 0;
}

function fromBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("base64url");
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function validScope(appId: string, platform: string, channel: string): platform is "ios" | "android" {
  return appIdPattern.test(appId) && (platform === "ios" || platform === "android") && channelPattern.test(channel);
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false;
  let diff = 0;
  for (let index = 0; index < left.byteLength; index += 1) diff |= left[index]! ^ right[index]!;
  return diff === 0;
}

function blobKey(sha256: string): string {
  return `blobs/${sha256}`;
}

function envelopeKey(appId: string, platform: string, updateId: string): string {
  return `envelopes/${appId}/${platform}/${updateId}`;
}

function channelKey(appId: string, platform: string, channel: string): string {
  return `channels/${appId}/${platform}/${channel}`;
}

function noContent(): Response {
  return new Response(null, { status: 204, headers: { "cache-control": "no-cache" } });
}

function json(status: number, body: unknown, etag?: string): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "cache-control": "no-store",
  };
  if (etag) headers.etag = etag;
  return new Response(JSON.stringify(body), { status, headers });
}
