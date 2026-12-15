import {
  hashInstallId,
  ingestEnvelope,
  ingestLimits,
  isFatalCrash,
  parseEvents,
  scrubCrashMessage,
  type CrashReport,
  type DeviceEvent,
  type SourceMapLookup,
  type IngestEnvelope,
  type IngestResponse,
} from "nitro-blocks-cloud-contract";
import { HttpError, json, nowIso, readJson, type Env } from "./http.ts";
import { crashGroupId, culprit, maxMapLoadsPerBatch, sourceMapLookup, symbolicateFrames } from "./symbolicate.ts";

interface IngestApp {
  id: string;
  project_id: string;
  bundle_id: string;
  platform: string;
}

const appCache = new Map<string, { app: IngestApp; until: number }>();
const fallbackWindows = new Map<string, { count: number; reset: number }>();

/** Per-isolate fallback when the rate limiting binding is absent (tests, older wrangler). */
function fallbackLimit(key: string, limit: number, now: number): boolean {
  const window = fallbackWindows.get(key);
  if (!window || window.reset <= now) {
    if (fallbackWindows.size >= 10_000) {
      for (const [id, entry] of fallbackWindows) if (entry.reset <= now) fallbackWindows.delete(id);
      if (fallbackWindows.size >= 10_000 && !window) return false;
    }
    fallbackWindows.set(key, { count: 1, reset: now + 60_000 });
    return true;
  }
  window.count += 1;
  return window.count <= limit;
}

async function appForKey(db: D1Database, key: string, now: number): Promise<IngestApp | null> {
  const cached = appCache.get(key);
  if (cached && cached.until > now) return cached.app;
  const app = await db
    .prepare(`SELECT id, project_id, bundle_id, platform FROM apps WHERE ingest_key = ?1`)
    .bind(key)
    .first<IngestApp>();
  if (app) {
    if (appCache.size >= 1024) appCache.clear();
    appCache.set(key, { app, until: now + 60_000 });
  }
  return app;
}

async function allowAtEdge(binding: RateLimit | undefined, key: string, limit: number, now: number): Promise<boolean> {
  return binding ? (await binding.limit({ key })).success : fallbackLimit(key, limit, now);
}

function rateLimited(): Response {
  return json(429, { error: "Too many batches. Retry later." }, { "retry-after": "60" });
}

/** D1 serializes this reservation across Cloudflare locations. Either both budgets advance or neither does. */
export async function reserveIngestBatch(db: D1Database, projectId: string, now: number): Promise<boolean> {
  const reserved = await db
    .prepare(
      `INSERT INTO ingest_quotas (scope, minute, batches)
       SELECT value, ?1, 1 FROM json_each(json_array('global', ?2))
       WHERE NOT EXISTS (
         SELECT 1 FROM ingest_quotas WHERE minute = ?1
           AND ((scope = 'global' AND batches >= 1200) OR (scope = ?2 AND batches >= 300))
       )
       ON CONFLICT (scope, minute) DO UPDATE SET batches = batches + 1
       RETURNING scope`,
    )
    .bind(Math.floor(now / 60_000), projectId)
    .all();
  return reserved.results.length === 2;
}

/** The update an event counts toward in funnels and daily metrics. */
export function updateKey(event: DeviceEvent): string {
  if (event.type === "session_started") {
    return event.bundle?.updateId ?? event.bundle?.source ?? "unknown";
  }
  if (event.type === "crash") {
    return event.crash?.bundle.updateId ?? event.crash?.bundle.source ?? "unknown";
  }
  return event.updateId ?? "none";
}

type EnvelopeHead = Omit<IngestEnvelope, "events">;

/** What the Cloud knows about the release a crashed session ran. */
interface SessionRelease {
  app_version: string | null;
  build_number: string | null;
  bundle_source: string;
  update_id: string | null;
  bundle_sha256: string | null;
  runtime_fingerprint: string | null;
  os_version: string | null;
  device_model: string | null;
}

/** A crash row ready to insert: release attribution resolved, frames symbolicated, group known. */
interface CrashRow {
  event: DeviceEvent & { crash: CrashReport };
  groupId: string;
  fatal: boolean;
  culprit: string | null;
  frames: string;
  symbolicated: boolean;
  message: string | null;
  release: SessionRelease & { update_key: string };
}

/** Sessions of the crashed processes, from this batch first and then from earlier batches. */
async function crashedSessions(
  db: D1Database,
  appId: string,
  envelope: EnvelopeHead,
  accepted: DeviceEvent[],
): Promise<Map<string, SessionRelease>> {
  const sessions = new Map<string, SessionRelease>();
  const wanted = new Set(accepted.filter((event) => event.type === "crash").map((event) => event.sessionId));
  if (wanted.size === 0) return sessions;
  for (const event of accepted) {
    if (event.type !== "session_started" || !wanted.has(event.sessionId) || !event.bundle) continue;
    sessions.set(event.sessionId, {
      app_version: envelope.app.version,
      build_number: envelope.app.buildNumber,
      bundle_source: event.bundle.source,
      update_id: event.bundle.updateId ?? null,
      bundle_sha256: event.bundle.sha256 ?? null,
      runtime_fingerprint: envelope.app.runtimeFingerprint ?? null,
      os_version: envelope.device.osVersion,
      device_model: envelope.device.model ?? null,
    });
  }
  const missing = [...wanted].filter((id) => !sessions.has(id));
  if (missing.length > 0) {
    const { results } = await db
      .prepare(
        `SELECT id, app_version, build_number, bundle_source, update_id, bundle_sha256, runtime_fingerprint, os_version,
           device_model
         FROM app_sessions WHERE app_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
      )
      .bind(appId, JSON.stringify(missing))
      .all<SessionRelease & { id: string }>();
    for (const { id, ...release } of results) sessions.set(id, release);
  }
  return sessions;
}

/**
 * The bundle digest a crash ran, for its source map: the crash's own digest, then its session's,
 * then the published update's, then the store build's embedded bundle.
 */
async function bundleDigest(db: D1Database, appId: string, release: SessionRelease): Promise<string | null> {
  if (release.bundle_sha256) return release.bundle_sha256;
  if (release.bundle_source === "ota" && release.update_id) {
    const update = await db
      .prepare(`SELECT bundle_sha256 FROM updates WHERE app_id = ?1 AND id = ?2`)
      .bind(appId, release.update_id)
      .first<{ bundle_sha256: string | null }>();
    return update?.bundle_sha256 ?? null;
  }
  if (release.bundle_source === "embedded" && release.app_version && release.build_number) {
    // Only a finished build, and with a known runtime only the build of that runtime: another build
    // can share the version and build number (a local or simulator build after the store build).
    const build = await db
      .prepare(
        `SELECT embedded_sha256 FROM builds WHERE app_id = ?1 AND version = ?2 AND build_number = ?3
           AND status = 'succeeded' AND embedded_sha256 IS NOT NULL
           AND (?4 IS NULL OR runtime_fingerprint = ?4)
         ORDER BY started_at DESC LIMIT 1`,
      )
      .bind(appId, release.app_version, release.build_number, release.runtime_fingerprint)
      .first<{ embedded_sha256: string }>();
    return build?.embedded_sha256 ?? null;
  }
  return null;
}

/** Resolves release attribution (crash fields, then the crashed session, then the envelope), symbolicates and groups. */
async function prepareCrashes(
  env: Env,
  appId: string,
  envelope: EnvelopeHead,
  accepted: DeviceEvent[],
): Promise<Map<string, CrashRow>> {
  const rows = new Map<string, CrashRow>();
  const sessions = await crashedSessions(env.DB, appId, envelope, accepted);
  // Each distinct map is fetched once per batch, and only a few are, whatever the crashes name.
  const budget = { loads: maxMapLoadsPerBatch };
  const maps = new Map<string, Promise<SourceMapLookup | undefined>>();
  for (const event of accepted) {
    if (event.type !== "crash" || !event.crash) continue;
    const crash = event.crash;
    const session = crash.attributed ? sessions.get(event.sessionId) : undefined;
    const fromCrash = crash.bundle.source !== "unknown";
    const sameRelease =
      (crash.appVersion === undefined || crash.appVersion === envelope.app.version) &&
      (crash.buildNumber === undefined || crash.buildNumber === envelope.app.buildNumber);
    // The session's digest belongs to the crash only when both name the same bundle.
    const sameBundle =
      !fromCrash ||
      (session?.bundle_source === crash.bundle.source && (session.update_id ?? undefined) === crash.bundle.updateId);
    const release: SessionRelease = {
      app_version: crash.appVersion ?? session?.app_version ?? envelope.app.version,
      build_number: crash.buildNumber ?? session?.build_number ?? envelope.app.buildNumber,
      bundle_source: fromCrash ? crash.bundle.source : (session?.bundle_source ?? "unknown"),
      update_id: fromCrash ? (crash.bundle.updateId ?? null) : (session?.update_id ?? null),
      bundle_sha256: crash.bundle.sha256 ?? (sameBundle ? (session?.bundle_sha256 ?? null) : null),
      runtime_fingerprint: session?.runtime_fingerprint ?? (sameRelease ? (envelope.app.runtimeFingerprint ?? null) : null),
      os_version: crash.osVersion ?? session?.os_version ?? envelope.device.osVersion,
      device_model: session?.device_model ?? envelope.device.model ?? null,
    };
    const hasJsFrames = crash.frames.some((frame) => frame.type === "js" && frame.column !== undefined);
    const digest = hasJsFrames ? await bundleDigest(env.DB, appId, release) : null;
    if (digest) release.bundle_sha256 = digest;
    let map = digest ? maps.get(digest) : undefined;
    if (digest && !map) {
      map = sourceMapLookup(env, appId, digest, budget);
      maps.set(digest, map);
    }
    const lookup = await map;
    const { frames, symbolicated } = symbolicateFrames(crash.frames, lookup);
    rows.set(event.eventId, {
      event: event as DeviceEvent & { crash: CrashReport },
      groupId: await crashGroupId(crash.kind, crash.exception?.type, frames),
      fatal: isFatalCrash(crash.kind),
      culprit: culprit(frames),
      frames: JSON.stringify(frames),
      symbolicated,
      message: crash.message ? scrubCrashMessage(crash.message) || null : null,
      release: { ...release, update_key: release.update_id ?? release.bundle_source },
    });
  }
  return rows;
}

function crashStatements(db: D1Database, appId: string, installHash: string, receivedAt: string, row: CrashRow): D1PreparedStatement[] {
  const { event, release } = row;
  const crash = event.crash;
  const occurredAt = new Date(event.at).toISOString();
  return [
    db
      .prepare(
        // Only for a crash event of this install: an event id already used by another event type is
        // a duplicate, and must not add a crash either.
        `INSERT OR IGNORE INTO crashes (app_id, event_id, group_id, session_id, install_hash, kind, fatal, attributed,
           occurred_at, received_at, app_version, build_number, update_key, bundle_source, update_id, bundle_sha256,
           runtime_fingerprint, os_version, device_model, exception_type, exception_code, signal, message, frames, symbolicated)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23,
           ?24, ?25
         WHERE EXISTS (SELECT 1 FROM events WHERE app_id = ?1 AND event_id = ?2 AND type = 'crash' AND install_hash = ?5)`,
      )
      .bind(
        appId,
        event.eventId,
        row.groupId,
        event.sessionId,
        installHash,
        crash.kind,
        row.fatal ? 1 : 0,
        crash.attributed ? 1 : 0,
        occurredAt,
        receivedAt,
        release.app_version,
        release.build_number,
        release.update_key,
        release.bundle_source,
        release.update_id,
        release.bundle_sha256,
        release.runtime_fingerprint,
        release.os_version,
        release.device_model,
        crash.exception?.type ?? null,
        crash.exception?.code ?? null,
        crash.exception?.signal ?? null,
        row.message,
        row.frames,
        row.symbolicated ? 1 : 0,
      ),
    // Counts only a crash the statement above inserted, so a retried batch never counts twice.
    db
      .prepare(
        `INSERT INTO crash_groups (app_id, id, kind, fatal, exception_type, culprit, occurrences, first_seen_at, last_seen_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7 WHERE changes() > 0
         ON CONFLICT (app_id, id) DO UPDATE SET
           occurrences = crash_groups.occurrences + 1,
           fatal = max(crash_groups.fatal, excluded.fatal),
           -- A group that ever crashed shows its fatal kind (js_fatal, not a later caught js_error).
           kind = CASE WHEN excluded.fatal > crash_groups.fatal THEN excluded.kind
             WHEN excluded.fatal = crash_groups.fatal AND excluded.last_seen_at >= crash_groups.last_seen_at THEN excluded.kind
             ELSE crash_groups.kind END,
           culprit = CASE WHEN excluded.last_seen_at >= crash_groups.last_seen_at THEN excluded.culprit ELSE crash_groups.culprit END,
           first_seen_at = min(crash_groups.first_seen_at, excluded.first_seen_at),
           last_seen_at = max(crash_groups.last_seen_at, excluded.last_seen_at)`,
      )
      .bind(appId, row.groupId, crash.kind, row.fatal ? 1 : 0, crash.exception?.type ?? null, row.culprit, occurredAt),
  ];
}

/**
 * POST /v1/ingest/events. Accepts a bounded batch, validates the schema and the time window,
 * pseudonymizes the install, and writes everything in one D1 transaction. Duplicates (same app and
 * event id) are ignored, so a client that retries after a lost response never double counts.
 */
export async function ingestEvents(env: Env, request: Request, now = Date.now()): Promise<Response> {
  if (!env.INSTALL_HASH_SALT || env.INSTALL_HASH_SALT.length < 16) {
    throw new HttpError(503, "Ingestion is not configured on this installation.");
  }
  // Cloudflare supplies this header at the edge. Never fall back to a caller's forwarded headers.
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  if (!(await allowAtEdge(env.INGEST_IP_LIMITER, `ip:${ip}`, 120, now))) return rateLimited();
  if (!(await allowAtEdge(env.INGEST_EDGE_LIMITER, "edge:global", 1200, now))) return rateLimited();
  const key = request.headers.get("x-nitro-ingest-key") ?? "";
  if (!/^nik_[0-9a-z]{10,40}$/.test(key)) throw new HttpError(401, "Send x-nitro-ingest-key.");
  if (!(await allowAtEdge(env.INGEST_KEY_LIMITER, `key:${key}`, 300, now))) return rateLimited();
  const app = await appForKey(env.DB, key, now);
  if (!app) throw new HttpError(401, "Unknown ingest key.");
  if (!(await reserveIngestBatch(env.DB, app.project_id, now))) return rateLimited();

  const parsed = ingestEnvelope.safeParse(await readJson(request, ingestLimits.maxBytes));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `Invalid batch at ${issue?.path.join(".") || "$"}.`);
  }
  const envelope = parsed.data;
  if (envelope.app.appId !== app.bundle_id || envelope.app.platform !== app.platform) {
    throw new HttpError(403, "The ingest key belongs to another app.");
  }
  const installHash = await hashInstallId(env.INSTALL_HASH_SALT, app.bundle_id, envelope.installId);
  if (!(await allowAtEdge(env.INGEST_LIMITER, `install:${app.id}:${installHash}`, 30, now))) return rateLimited();

  const { accepted, rejected } = parseEvents(envelope.events, now);
  if (accepted.length === 0) {
    return json(202, { accepted: 0, duplicates: 0, rejected: rejected.length } satisfies IngestResponse);
  }
  const receivedAt = nowIso(now);
  const crashes = await prepareCrashes(env, app.id, envelope, accepted);
  const statements: D1PreparedStatement[] = [];
  const eventStatements: number[] = [];
  for (const event of accepted) {
    eventStatements.push(statements.length);
    statements.push(
      env.DB
        .prepare(
          `INSERT OR IGNORE INTO events (app_id, event_id, session_id, install_hash, type, update_key, attempt, detail,
             occurred_at, received_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
        )
        .bind(
          app.id,
          event.eventId,
          event.sessionId,
          installHash,
          event.type,
          // A crash counts toward the update its session ran, as in `crashes`.
          crashes.get(event.eventId)?.release.update_key ?? updateKey(event),
          event.attempt ?? null,
          event.detail ?? null,
          new Date(event.at).toISOString(),
          receivedAt,
        ),
    );
    if (event.type !== "session_started") {
      statements.push(
        env.DB.prepare(
          `INSERT INTO installations (app_id, install_hash, first_seen_at, last_seen_at, os_version, app_version,
             build_number, runtime_fingerprint, device_model)
           SELECT ?1, ?2, ?3, ?3, ?4, ?5, ?6, ?7, ?8 WHERE changes() > 0
           ON CONFLICT (app_id, install_hash) DO UPDATE SET
             last_seen_at = max(installations.last_seen_at, excluded.last_seen_at),
             device_model = coalesce(installations.device_model, excluded.device_model),
             os_version = CASE WHEN last_session_at IS NULL THEN excluded.os_version ELSE installations.os_version END,
             app_version = CASE WHEN last_session_at IS NULL THEN excluded.app_version ELSE installations.app_version END,
             build_number = CASE WHEN last_session_at IS NULL THEN excluded.build_number ELSE installations.build_number END,
             runtime_fingerprint = CASE WHEN last_session_at IS NULL
               THEN coalesce(excluded.runtime_fingerprint, installations.runtime_fingerprint) ELSE installations.runtime_fingerprint END
           WHERE installations.last_seen_at < excluded.last_seen_at`,
        ).bind(
          app.id, installHash, receivedAt, envelope.device.osVersion, envelope.app.version,
          envelope.app.buildNumber, envelope.app.runtimeFingerprint ?? null, envelope.device.model ?? null,
        ),
      );
      const crash = crashes.get(event.eventId);
      if (crash) statements.push(...crashStatements(env.DB, app.id, installHash, receivedAt, crash));
      continue;
    }
    // A session must come from the event inserted by the immediately preceding statement.
    statements.push(
      env.DB
        .prepare(
          `INSERT OR IGNORE INTO app_sessions (id, app_id, install_hash, started_at, received_at, bundle_source, update_id,
             bundle_sha256, runtime_fingerprint, channel, app_version, build_number, os_version, device_model)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14 WHERE changes() > 0`,
        )
        .bind(
          event.sessionId,
          app.id,
          installHash,
          new Date(event.at).toISOString(),
          receivedAt,
          event.bundle!.source,
          event.bundle!.updateId ?? null,
          event.bundle!.sha256 ?? null,
          envelope.app.runtimeFingerprint ?? null,
          envelope.app.channel ?? null,
          envelope.app.version,
          envelope.app.buildNumber,
          envelope.device.osVersion,
          envelope.device.model ?? null,
        ),
    );
  }
  const results = await env.DB.batch(statements);
  // `changes` also counts rows written by the metrics trigger, so only test for zero.
  const inserted = eventStatements.filter((index) => (results[index]?.meta.changes ?? 0) > 0).length;
  return json(202, {
    accepted: inserted,
    duplicates: accepted.length - inserted,
    rejected: rejected.length,
  } satisfies IngestResponse);
}
