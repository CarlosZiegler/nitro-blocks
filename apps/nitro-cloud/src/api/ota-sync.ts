import { auditWrite, type AuditActor } from "../data/audit.ts";
import { channelPattern, prefixed, sha256Pattern, uuidV7Pattern, type SyncResult } from "nitro-blocks-cloud-contract";
import { nowIso, type Env } from "./http.ts";

interface ChannelRelease {
  sequence: number;
  updateId: string;
  runtimeFingerprint: string;
  rollout: number;
  createdAt: string;
  expiresAt: string;
  envelopeRaw: string;
}

export interface ManifestSummary {
  sha256?: string;
  size?: number;
  keyId?: string;
  rollbackTo?: string;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

function fromBase64Url(value: string): string {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Reads display fields from a stored envelope. The OTA server verified the signature when it
 * promoted the release; the dashboard only shows these values and never serves them.
 */
export function summarizeEnvelope(raw: string): ManifestSummary {
  try {
    const envelope = JSON.parse(raw) as { manifest?: string; keyId?: string };
    if (typeof envelope.manifest !== "string") return {};
    const manifest = JSON.parse(fromBase64Url(envelope.manifest)) as {
      launchAsset?: { sha256?: unknown; size?: unknown };
      rollback?: { to?: unknown };
    };
    const sha256 = manifest.launchAsset?.sha256;
    const size = manifest.launchAsset?.size;
    const rollbackTo = manifest.rollback?.to;
    return {
      sha256: typeof sha256 === "string" && sha256Pattern.test(sha256) ? sha256 : undefined,
      size: typeof size === "number" && Number.isInteger(size) ? size : undefined,
      keyId: typeof envelope.keyId === "string" ? envelope.keyId.slice(0, 80) : undefined,
      rollbackTo:
        rollbackTo === "embedded" || (typeof rollbackTo === "string" && uuidV7Pattern.test(rollbackTo))
          ? (rollbackTo as string)
          : undefined,
    };
  } catch {
    return {};
  }
}

function parseReleases(value: unknown): { sequence: number; etag?: string; releases: ChannelRelease[] } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as { sequence?: unknown; etag?: unknown; releases?: unknown };
  if (typeof record.sequence !== "number" || !Array.isArray(record.releases)) return undefined;
  const releases = record.releases.filter(
    (release): release is ChannelRelease =>
      !!release &&
      typeof release === "object" &&
      Number.isInteger((release as ChannelRelease).sequence) &&
      typeof (release as ChannelRelease).updateId === "string" &&
      uuidV7Pattern.test((release as ChannelRelease).updateId.toLowerCase()) &&
      typeof (release as ChannelRelease).runtimeFingerprint === "string" &&
      sha256Pattern.test((release as ChannelRelease).runtimeFingerprint) &&
      Number.isInteger((release as ChannelRelease).rollout) &&
      typeof (release as ChannelRelease).envelopeRaw === "string",
  );
  return { sequence: record.sequence, etag: typeof record.etag === "string" ? record.etag : undefined, releases };
}

/**
 * Reads one channel from the OTA Worker's admin API and indexes its releases idempotently.
 * The OTA server stays the source of truth; a lost or late report from nitro-ship is repaired here.
 */
export async function syncChannel(
  env: Env,
  app: { id: string; bundle_id: string; platform: string; ota_server: string },
  channel: string,
  fetchImpl: FetchLike = fetch,
  audit?: { actor: AuditActor; projectId: string },
): Promise<SyncResult> {
  const result: SyncResult = { appId: app.id, channel, added: 0 };
  const record = async (error: string | undefined, sequence = 0, etag: string | null = null) => {
    const mutation = env.DB
      .prepare(
        `INSERT INTO channel_states (app_id, channel, sequence, etag, synced_at, error) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (app_id, channel) DO UPDATE SET
           sequence = CASE WHEN excluded.error IS NULL THEN excluded.sequence ELSE channel_states.sequence END,
           etag = CASE WHEN excluded.error IS NULL THEN excluded.etag ELSE channel_states.etag END,
           synced_at = excluded.synced_at, error = excluded.error`,
      )
      .bind(app.id, channel, sequence, etag, nowIso(), error ?? null);
    if (audit) await env.DB.batch([mutation, auditWrite(env.DB, audit.actor, audit.projectId, "ota.sync", app.id)]);
    else await mutation.run();
  };
  if (!channelPattern.test(channel)) return { ...result, error: "Invalid channel name." };
  if (!env.OTA_ADMIN_TOKEN) {
    await record("Set OTA_ADMIN_TOKEN to read channel state.");
    return { ...result, error: "Set OTA_ADMIN_TOKEN to read channel state." };
  }
  const origin = URL.parse(app.ota_server)?.origin;
  if (!origin || !env.OTA_ADMIN_ORIGINS?.split(",").map((value) => value.trim()).includes(origin)) {
    const error = "Add this origin to OTA_ADMIN_ORIGINS to read channel state.";
    await record(error);
    return { ...result, error };
  }
  const url = new URL(
    `/v1/admin/channels/${encodeURIComponent(app.bundle_id)}/${app.platform}/${encodeURIComponent(channel)}`,
    origin,
  );
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${env.OTA_ADMIN_TOKEN}`, accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
    });
  } catch {
    await record("The OTA server did not answer.");
    return { ...result, error: "The OTA server did not answer." };
  }
  if (response.status === 404) {
    await record(undefined, 0, null);
    return { ...result, sequence: 0 };
  }
  const state = response.ok ? parseReleases(await response.json().catch(() => undefined)) : undefined;
  if (!state) {
    const error = `The OTA server answered ${response.status}.`;
    await record(error);
    return { ...result, error };
  }
  const now = nowIso();
  const statements: D1PreparedStatement[] = [];
  for (const release of state.releases) {
    const summary = summarizeEnvelope(release.envelopeRaw);
    const updateId = release.updateId.toLowerCase();
    statements.push(
      env.DB
        .prepare(
          `INSERT INTO updates (id, app_id, channel, sequence, rollout, runtime_fingerprint, bundle_sha256, bundle_size,
             key_id, rollback_to, created_at, expires_at, source)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 'ota-sync')
           ON CONFLICT (id) DO UPDATE SET rollout = excluded.rollout, expires_at = excluded.expires_at,
             bundle_sha256 = coalesce(updates.bundle_sha256, excluded.bundle_sha256),
             bundle_size = coalesce(updates.bundle_size, excluded.bundle_size)
           WHERE updates.app_id = excluded.app_id
           ON CONFLICT (app_id, channel, sequence) DO NOTHING`,
        )
        .bind(
          updateId,
          app.id,
          channel,
          release.sequence,
          release.rollout,
          release.runtimeFingerprint,
          summary.sha256 ?? null,
          summary.size ?? null,
          summary.keyId ?? null,
          summary.rollbackTo ?? null,
          release.createdAt,
          release.expiresAt,
        ),
      env.DB
        .prepare(
          `INSERT INTO rollout_actions (id, app_id, channel, update_id, action, rollout, actor, result, created_at)
           SELECT ?1, ?2, ?3, ?4, 'observed', ?5, 'ota-server', 'confirmed', ?6
           WHERE EXISTS (SELECT 1 FROM updates WHERE id = ?4 AND app_id = ?2)
             AND NOT EXISTS (SELECT 1 FROM rollout_actions WHERE update_id = ?4)`,
        )
        .bind(prefixed("act_", 16), app.id, channel, updateId, release.rollout, now),
    );
  }
  if (statements.length > 0) {
    const writes = audit ? statements.flatMap((statement, index) => [
      statement, auditWrite(env.DB, audit.actor, audit.projectId, "ota.sync_release", state.releases[Math.floor(index / 2)]!.updateId),
    ]) : statements;
    const results = await env.DB.batch(writes);
    const stride = audit ? 4 : 2;
    result.added = results.filter((_, index) => index % stride === stride - (audit ? 2 : 1))
      .reduce((sum, item) => sum + (item.meta.changes ?? 0), 0);
  }
  await record(undefined, state.sequence, state.etag ?? null);
  return { ...result, sequence: state.sequence };
}

export async function syncAll(env: Env, fetchImpl: FetchLike = fetch, projectId?: string, actor?: AuditActor): Promise<SyncResult[]> {
  const query = projectId
    ? env.DB.prepare(`SELECT id, bundle_id, platform, ota_server, ota_channels FROM apps WHERE ota_server IS NOT NULL AND project_id = ?1`).bind(projectId)
    : env.DB.prepare(`SELECT id, bundle_id, platform, ota_server, ota_channels FROM apps WHERE ota_server IS NOT NULL`);
  const { results } = await query.all<{ id: string; bundle_id: string; platform: string; ota_server: string; ota_channels: string }>();
  const outcomes: SyncResult[] = [];
  for (const app of results) {
    let channels: string[] = [];
    try {
      channels = (JSON.parse(app.ota_channels) as unknown[]).filter((value): value is string => typeof value === "string");
    } catch {
      channels = [];
    }
    for (const channel of channels) outcomes.push(await syncChannel(env, app, channel, fetchImpl, projectId && actor ? { projectId, actor } : undefined));
  }
  return outcomes;
}
