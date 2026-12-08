import {
  base64UrlToBytes,
  buildManifest,
  hbcSha256,
  loadSigningKey,
  signBytes,
  type Envelope,
  type Manifest,
  type SigningKey,
} from "nitro-ota-publish";
import { ShipError } from "../core/errors.ts";
import type { Redactor } from "../core/redaction.ts";
import type { Platform } from "../core/types.ts";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface LaunchAssetRef {
  sha256: string;
  size: number;
  bytes?: Uint8Array;
}

export interface PublishRequest {
  server: string;
  token: string;
  appId: string;
  platform: Platform;
  channel: string;
  runtimeFingerprint: string;
  frameworkId: string;
  hbcVersion: number;
  rollout: number;
  launch: LaunchAssetRef;
  rollback?: { to: string };
  expiresAt: Date;
  metadata: Record<string, unknown> | ((previous?: Manifest) => Promise<Record<string, unknown>>);
  key: SigningKey;
  fetchImpl: FetchLike;
  now?: Date;
}

export interface PublishResult {
  sequence: number;
  updateId: string;
  sha256: string;
}

interface ChannelView {
  sequence: number;
  etag: string;
  releases: { updateId: string; runtimeFingerprint: string; envelopeRaw: string }[];
}

export async function signingKeyFor(options: {
  appId: string;
  keyId?: string;
  env: NodeJS.ProcessEnv;
  redactor?: Redactor;
}): Promise<SigningKey> {
  try {
    const key = await loadSigningKey({ appId: options.appId, keyId: options.keyId, env: options.env });
    options.redactor?.add(key.privateKeySeedBase64url);
    return key;
  } catch (error) {
    throw new ShipError(
      "OTA",
      error instanceof Error ? error.message : "Cannot load the OTA signing key.",
      { cause: error },
    );
  }
}

export function serverOrigin(value: string | undefined): string {
  if (!value?.trim()) {
    throw new ShipError("OTA", "Pass --server, set ota.server, or set NITRO_OTA_SERVER.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ShipError("OTA", "The update server must be an absolute http(s) origin.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new ShipError("OTA", "The update server must be an origin without a path, query, or credentials.");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new ShipError("OTA", "The update server must be https, or http on localhost.");
  }
  return url.origin;
}

/** Upload the blob, then the envelope, then conditionally promote the channel. One retry on a lost race. */
export async function publishRelease(request: PublishRequest): Promise<PublishResult> {
  let channel = await readChannel(request);
  for (let attempt = 0; attempt < 2; attempt++) {
    const now = request.now ?? new Date();
    const metadata = typeof request.metadata === "function"
      ? await request.metadata(latestForRuntime(channel, request.runtimeFingerprint))
      : request.metadata;
    const built = buildManifest(
      {
        appId: request.appId,
        platform: request.platform,
        channel: request.channel,
        runtimeFingerprint: request.runtimeFingerprint,
        frameworkId: request.frameworkId,
        hbcVersion: request.hbcVersion,
        sequence: channel.sequence + 1,
        expiresAt: request.expiresAt,
        launchAsset: {
          sha256: request.launch.sha256,
          size: request.launch.size,
          url: `/v1/blobs/${request.launch.sha256}`,
        },
        rollback: request.rollback,
        metadata,
      },
      now,
    );
    const envelope = signBytes(built.bytes, request.key);
    await uploadBlob(request);
    await uploadEnvelope(request, built.manifest.updateId, envelope);
    const promoted = await promote(request, channel.etag, built.manifest.updateId);
    if (promoted.ok) return { sequence: built.manifest.sequence, updateId: built.manifest.updateId, sha256: request.launch.sha256 };
    if (attempt === 1) {
      throw new ShipError("OTA", "The channel changed twice during publish. Read it again and retry.");
    }
    channel = await readChannel(request);
  }
  throw new ShipError("OTA", "The channel changed during publish.");
}

function latestForRuntime(channel: ChannelView, fingerprint: string): Manifest | undefined {
  let latest: Manifest | undefined;
  for (const entry of channel.releases) {
    if (entry.runtimeFingerprint !== fingerprint) continue;
    const manifest = decodeManifest(entry.envelopeRaw);
    if (!manifest.rollback && (!latest || manifest.sequence > latest.sequence)) latest = manifest;
  }
  return latest;
}

export async function launchAssetForRollback(
  request: Pick<PublishRequest, "server" | "token" | "appId" | "platform" | "channel" | "fetchImpl">,
  updateId: string,
  fingerprint: string,
): Promise<LaunchAssetRef> {
  const channel = await readChannel(request);
  const release = channel.releases.find((entry) => entry.updateId === updateId);
  if (!release) {
    throw new ShipError("OTA", `Channel ${request.channel} has no update ${updateId} to roll back to.`);
  }
  const manifest = decodeManifest(release.envelopeRaw);
  if (manifest.runtimeFingerprint !== fingerprint) {
    throw new ShipError(
      "OTA",
      `Update ${updateId} is for runtime fingerprint ${manifest.runtimeFingerprint}, not ${fingerprint}.`,
    );
  }
  const sha256 = manifest.launchAsset.sha256;
  const size = manifest.launchAsset.size;
  const response = await request.fetchImpl(`${request.server}/v1/blobs/${sha256}`, { redirect: "error" });
  if (response.status !== 200) {
    throw new ShipError("OTA", `The blob for update ${updateId} is not on the server (${response.status}).`);
  }
  return { sha256, size };
}

async function uploadBlob(request: PublishRequest): Promise<void> {
  if (!request.launch.bytes) {
    const existing = await request.fetchImpl(`${request.server}/v1/blobs/${request.launch.sha256}`, {
      redirect: "error",
    });
    if (existing.status === 200) return;
    throw new ShipError("OTA", `Upload the launch asset before publishing. The blob returned ${existing.status}.`);
  }
  const hashed = hbcSha256(request.launch.bytes);
  if (hashed.sha256 !== request.launch.sha256 || hashed.size !== request.launch.size) {
    throw new ShipError("OTA", "The launch asset bytes do not match the sha256 passed to publish.");
  }
  const response = await send(
    request,
    `/v1/admin/blobs/${request.launch.sha256}`,
    {
      method: "PUT",
      headers: { "content-type": "application/vnd.hermes.hbc" },
      body: Buffer.from(request.launch.bytes),
    },
  );
  if (response.status !== 200 && response.status !== 201) {
    throw new ShipError("OTA", `Blob upload failed (${response.status}). ${await safeText(response)}`);
  }
}

async function uploadEnvelope(request: PublishRequest, updateId: string, envelope: Envelope): Promise<void> {
  const response = await send(
    request,
    `/v1/admin/envelopes/${encodeURIComponent(request.appId)}/${request.platform}/${updateId}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(envelope),
    },
  );
  if (response.status !== 200 && response.status !== 201) {
    throw new ShipError("OTA", `Envelope upload failed (${response.status}). ${await safeText(response)}`);
  }
}

async function promote(
  request: PublishRequest,
  etag: string,
  updateId: string,
): Promise<{ ok: true } | { ok: false }> {
  const response = await send(
    request,
    `/v1/admin/channels/${encodeURIComponent(request.appId)}/${request.platform}/${encodeURIComponent(request.channel)}/promote`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "if-match": etag },
      body: JSON.stringify({
        updateId,
        runtimeFingerprint: request.runtimeFingerprint,
        rollout: request.rollout,
      }),
    },
  );
  if (response.status === 200) return { ok: true };
  if (response.status === 412 || response.status === 409) return { ok: false };
  throw new ShipError("OTA", `Promote failed (${response.status}). ${await safeText(response)}`);
}

async function readChannel(
  request: Pick<PublishRequest, "server" | "token" | "appId" | "platform" | "channel" | "fetchImpl">,
): Promise<ChannelView> {
  const response = await send(
    request,
    `/v1/admin/channels/${encodeURIComponent(request.appId)}/${request.platform}/${encodeURIComponent(request.channel)}`,
    { method: "GET" },
  );
  if (response.status === 404) return { sequence: 0, etag: "*", releases: [] };
  if (response.status !== 200) {
    throw new ShipError("OTA", `Cannot read channel ${request.channel} (${response.status}). ${await safeText(response)}`);
  }
  const body = (await response.json()) as {
    sequence?: unknown;
    etag?: unknown;
    releases?: { updateId?: unknown; runtimeFingerprint?: unknown; envelopeRaw?: unknown }[];
  };
  if (typeof body.sequence !== "number" || typeof body.etag !== "string" || !Array.isArray(body.releases)) {
    throw new ShipError("OTA", "The channel response did not include a sequence and etag.");
  }
  return {
    sequence: body.sequence,
    etag: body.etag,
    releases: body.releases.flatMap((entry) => {
      if (
        typeof entry.updateId !== "string" ||
        typeof entry.runtimeFingerprint !== "string" ||
        typeof entry.envelopeRaw !== "string"
      ) {
        return [];
      }
      return [{ updateId: entry.updateId, runtimeFingerprint: entry.runtimeFingerprint, envelopeRaw: entry.envelopeRaw }];
    }),
  };
}

function decodeManifest(envelopeRaw: string): Manifest {
  let envelope: { manifest?: unknown };
  try {
    envelope = JSON.parse(envelopeRaw) as { manifest?: unknown };
    if (typeof envelope.manifest !== "string") throw new Error("manifest");
    return JSON.parse(new TextDecoder().decode(base64UrlToBytes(envelope.manifest))) as Manifest;
  } catch (error) {
    throw new ShipError("OTA", "The stored envelope is not a signed manifest.", { cause: error });
  }
}

async function send(
  request: Pick<PublishRequest, "server" | "token" | "fetchImpl">,
  path: string,
  init: RequestInit,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${request.token}`);
  try {
    return await request.fetchImpl(`${request.server}${path}`, { ...init, headers, redirect: "error" });
  } catch (error) {
    throw new ShipError("OTA", `Cannot reach the update server at ${request.server}.`, { cause: error });
  }
}

async function safeText(response: Response): Promise<string> {
  const text = (await response.text()).replace(/[\r\n]+/g, " ").slice(0, 300);
  return text;
}

export function bytecodeLaunch(bytes: Uint8Array): LaunchAssetRef {
  return { ...hbcSha256(bytes), bytes };
}
