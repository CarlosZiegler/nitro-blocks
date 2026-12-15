import { auditWrite } from "../data/audit.ts";
import { registerApp } from "../data/management.ts";
import {
  buildReport,
  prefixed,
  submissionReport,
  updateReport,
  uuidV7Pattern,
  type BuildReport,
} from "nitro-blocks-cloud-contract";
import { authenticateToken, type TokenPrincipal } from "./auth.ts";
import { HttpError, json, nowIso, readJson, type Env } from "./http.ts";

const maxReportBytes = 64 * 1024;
const terminal = new Set(["succeeded", "failed", "canceled"]);

function parse<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `Invalid report at ${issue?.path.join(".") || "$"}: ${issue?.message ?? "invalid"}.`);
  }
  return result.data;
}

/** Stores a timestamp in UTC (`Z`), so text order and UTC day cuts hold whatever offset a client sent. */
function utc(value: string): string;
function utc(value: string | undefined): string | null;
function utc(value: string | undefined): string | null {
  return value === undefined ? null : new Date(value).toISOString();
}

function requirePath(projectId: string | undefined, principal: TokenPrincipal) {
  if (projectId !== undefined && projectId !== principal.projectId) {
    throw new HttpError(403, "The token belongs to another project.");
  }
}

/** PUT /v1/projects/{projectId}/builds/{buildId}: idempotent upsert of one build attempt. */
export async function putBuild(env: Env, request: Request, projectId: string, buildId: string): Promise<Response> {
  const principal = await authenticateToken(env, request, "builds:write");
  requirePath(projectId, principal);
  const report = parse<BuildReport>(buildReport, await readJson(request, maxReportBytes));
  if (report.buildId !== buildId) throw new HttpError(400, "The build id in the path and the body differ.");
  const appId = (await registerApp(env.DB, principal, principal.projectId, report.appId, report.platform)).id;
  const current = await env.DB
    .prepare(`SELECT app_id, status FROM builds WHERE id = ?1`)
    .bind(buildId)
    .first<{ app_id: string; status: string }>();
  if (current && current.app_id !== appId) throw new HttpError(409, "This build id belongs to another app.");
  // A late retry of an earlier progress report never reopens a finished build.
  if (current && terminal.has(current.status) && report.status === "running") {
    return json(200, { buildId, status: current.status, ignored: true });
  }
  const statements: D1PreparedStatement[] = [];
  if (report.runtime) {
    const runtime = report.runtime;
    statements.push(
      env.DB
        .prepare(
          `INSERT INTO runtimes (app_id, fingerprint, framework_id, hbc_version, descriptor_source, hermes_revision,
             sdk_version, layout_provider, first_seen_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
           ON CONFLICT (app_id, fingerprint) DO UPDATE SET descriptor_source = CASE
             WHEN runtimes.descriptor_source = 'hbc-header' THEN excluded.descriptor_source ELSE runtimes.descriptor_source END`,
        )
        .bind(
          appId,
          runtime.runtimeFingerprint,
          runtime.frameworkId,
          runtime.hbcVersion,
          runtime.descriptorSource,
          runtime.hermesRevision ?? null,
          runtime.sdkVersion ?? null,
          runtime.layoutProvider ?? null,
          nowIso(),
        ),
      auditWrite(env.DB, principal, projectId, "runtimes.report", appId),
    );
  }
  statements.push(
    env.DB
      .prepare(
        `INSERT INTO builds (id, app_id, profile, distribution, status, version, build_number, git_commit, git_branch,
           git_dirty, runtime_fingerprint, embedded_sha256, embedded_size, artifact_kind, artifact_name,
           artifact_sha256, artifact_size, phases, error_code, error_message, log_summary, tool_version,
           started_at, finished_at, updated_at, git_committed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21,
           ?22, ?23, ?24, ?25, ?26)
         ON CONFLICT (id) DO UPDATE SET
           status = excluded.status,
           version = coalesce(excluded.version, builds.version),
           build_number = coalesce(excluded.build_number, builds.build_number),
           git_commit = coalesce(excluded.git_commit, builds.git_commit),
           git_branch = coalesce(excluded.git_branch, builds.git_branch),
           git_dirty = coalesce(excluded.git_dirty, builds.git_dirty),
           git_committed_at = coalesce(excluded.git_committed_at, builds.git_committed_at),
           runtime_fingerprint = coalesce(excluded.runtime_fingerprint, builds.runtime_fingerprint),
           embedded_sha256 = coalesce(excluded.embedded_sha256, builds.embedded_sha256),
           embedded_size = coalesce(excluded.embedded_size, builds.embedded_size),
           artifact_kind = coalesce(excluded.artifact_kind, builds.artifact_kind),
           artifact_name = coalesce(excluded.artifact_name, builds.artifact_name),
           artifact_sha256 = coalesce(excluded.artifact_sha256, builds.artifact_sha256),
           artifact_size = coalesce(excluded.artifact_size, builds.artifact_size),
           phases = excluded.phases,
           error_code = excluded.error_code,
           error_message = excluded.error_message,
           log_summary = coalesce(excluded.log_summary, builds.log_summary),
           finished_at = excluded.finished_at,
           updated_at = excluded.updated_at
         WHERE builds.app_id = excluded.app_id
           AND (builds.status = 'running' OR excluded.status != 'running')`,
      )
      .bind(
        buildId,
        appId,
        report.profile,
        report.distribution,
        report.status,
        report.version ?? null,
        report.buildNumber ?? null,
        report.git?.commit ?? null,
        report.git?.branch ?? null,
        report.git?.dirty === undefined ? null : Number(report.git.dirty),
        report.runtime?.runtimeFingerprint ?? null,
        report.embedded?.sha256 ?? null,
        report.embedded?.size ?? null,
        report.artifact?.kind ?? null,
        report.artifact?.fileName ?? null,
        report.artifact?.sha256 ?? null,
        report.artifact?.size ?? null,
        JSON.stringify(report.phases),
        report.error?.code ?? null,
        report.error?.message ?? null,
        report.logSummary ?? null,
        report.tool.version,
        utc(report.startedAt),
        utc(report.finishedAt),
        nowIso(),
        utc(report.git?.committedAt),
      ),
  );
  statements.push(auditWrite(env.DB, principal, projectId, "builds.report", buildId));
  const results = await env.DB.batch(statements);
  if (!results.at(-2)?.meta.changes) {
    const winner = await env.DB.prepare(`SELECT app_id, status FROM builds WHERE id = ?1`).bind(buildId)
      .first<{ app_id: string; status: string }>();
    if (winner?.app_id !== appId) throw new HttpError(409, "This build id belongs to another app.");
    return json(200, { buildId, status: winner.status, ignored: true });
  }
  return json(current ? 200 : 201, { buildId, appId, status: report.status });
}

async function buildInProject(db: D1Database, buildId: string, projectId: string): Promise<void> {
  const row = await db
    .prepare(`SELECT a.project_id FROM builds b JOIN apps a ON a.id = b.app_id WHERE b.id = ?1`)
    .bind(buildId)
    .first<{ project_id: string }>();
  if (!row) throw new HttpError(404, "Report the build before its submission.");
  if (row.project_id !== projectId) throw new HttpError(403, "The build belongs to another project.");
}

/** PUT /v1/builds/{buildId}/submissions/{submissionId}. */
export async function putSubmission(env: Env, request: Request, buildId: string, submissionId: string): Promise<Response> {
  const principal = await authenticateToken(env, request, "builds:write");
  const report = parse(submissionReport, await readJson(request, maxReportBytes));
  if (report.buildId !== buildId || report.submissionId !== submissionId) {
    throw new HttpError(400, "The ids in the path and the body differ.");
  }
  await buildInProject(env.DB, buildId, principal.projectId);
  const existing = await env.DB
    .prepare(`SELECT build_id FROM submissions WHERE id = ?1`)
    .bind(submissionId)
    .first<{ build_id: string }>();
  if (existing && existing.build_id !== buildId) throw new HttpError(409, "This submission id belongs to another build.");
  const [stored] = await env.DB.batch([env.DB
    .prepare(
      `INSERT INTO submissions (id, build_id, store, track, status, attempt, store_url, message, started_at, finished_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
       ON CONFLICT (id) DO UPDATE SET status = excluded.status, attempt = excluded.attempt,
         store_url = coalesce(excluded.store_url, submissions.store_url), message = excluded.message,
         finished_at = excluded.finished_at, updated_at = excluded.updated_at
       WHERE submissions.build_id = excluded.build_id`,
    )
    .bind(
      submissionId,
      buildId,
      report.store,
      report.track ?? null,
      report.status,
      report.attempt,
      report.storeUrl ?? null,
      report.message ?? null,
      utc(report.startedAt),
      utc(report.finishedAt),
      nowIso(),
    ),
    auditWrite(env.DB, principal, principal.projectId, "submissions.report", submissionId),
  ]);
  if (!stored?.meta.changes) throw new HttpError(409, "This submission id belongs to another build.");
  return json(existing ? 200 : 201, { submissionId, status: report.status });
}

/** PUT /v1/projects/{projectId}/updates/{updateId}: a publication confirmed by the OTA server. */
export async function putUpdate(env: Env, request: Request, projectId: string, updateId: string): Promise<Response> {
  const principal = await authenticateToken(env, request, "updates:write");
  requirePath(projectId, principal);
  const report = parse(updateReport, await readJson(request, maxReportBytes));
  if (report.updateId !== updateId) throw new HttpError(400, "The update id in the path and the body differ.");
  if (report.targetBuildId && !uuidV7Pattern.test(report.targetBuildId)) throw new HttpError(400, "Bad build id.");
  const appId = (await registerApp(env.DB, principal, principal.projectId, report.appId, report.platform)).id;
  const existing = await env.DB
    .prepare(`SELECT app_id FROM updates WHERE id = ?1`)
    .bind(updateId)
    .first<{ app_id: string }>();
  if (existing && existing.app_id !== appId) throw new HttpError(409, "This update id belongs to another app.");
  const now = nowIso();
  await env.DB.batch([
    env.DB
      .prepare(
        `INSERT INTO updates (id, app_id, channel, sequence, rollout, runtime_fingerprint, bundle_sha256, bundle_size,
           key_id, rollback_to, target_build_id, created_at, source)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 'ship')
         ON CONFLICT (id) DO UPDATE SET target_build_id = coalesce(excluded.target_build_id, updates.target_build_id),
           key_id = coalesce(excluded.key_id, updates.key_id)
         WHERE updates.app_id = excluded.app_id
         ON CONFLICT (app_id, channel, sequence) DO NOTHING`,
      )
      .bind(
        updateId,
        appId,
        report.channel,
        report.sequence,
        report.rollout,
        report.runtimeFingerprint,
        report.bundle.sha256,
        report.bundle.size,
        report.keyId ?? null,
        report.rollbackTo ?? null,
        report.targetBuildId ?? null,
        utc(report.publishedAt),
      ),
    auditWrite(env.DB, principal, projectId, "updates.report", updateId),
    env.DB
      .prepare(
        `INSERT INTO rollout_actions (id, app_id, channel, update_id, action, rollout, actor, result, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'nitro-ship', 'confirmed', ?7
         WHERE EXISTS (SELECT 1 FROM updates WHERE id = ?4 AND app_id = ?2)
           AND NOT EXISTS (SELECT 1 FROM rollout_actions WHERE update_id = ?4 AND action != 'observed')`,
      )
      .bind(prefixed("act_", 16), appId, report.channel, updateId, report.rollbackTo ? "rollback" : "publish", report.rollout, now),
    auditWrite(env.DB, principal, projectId, "updates.record_rollout", updateId),
  ]);
  return json(existing ? 200 : 201, { updateId, appId });
}
