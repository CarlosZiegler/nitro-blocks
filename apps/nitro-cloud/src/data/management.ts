import {
  cloudName,
  idPrefix,
  otaSettings,
  prefixed,
  retention,
  slugPattern,
  type CloudApp,
  type CloudPrivacy,
  type CloudProject,
  type CloudToken,
  type CreatedToken,
  type OtaSettings,
  type Platform,
  type Scope,
} from "nitro-blocks-cloud-contract";
import { createApiToken, parseScopes } from "../api/auth.ts";
import { HttpError, isLoopback, nowIso, type Env } from "../api/http.ts";
import { sourceMapRetentionDays } from "../api/retention.ts";
import { auditWrite, type AuditActor } from "./audit.ts";
import { getProject } from "./queries.ts";

export async function createProject(
  db: D1Database,
  actor: AuditActor,
  name: string,
): Promise<CloudProject> {
  const valid = cloudName.safeParse(name);
  if (!valid.success) throw new HttpError(400, "Give the project a name of up to 80 characters.");
  const base = valid.data
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const id = prefixed(idPrefix.project, 16);
  const project = {
    id,
    slug: `${slugPattern.test(base) ? base : "project"}-${id.slice(-8)}`,
    name: valid.data,
    created_at: nowIso(),
  };
  await db.batch([
    db
      .prepare(
        `INSERT INTO projects (id, org_id, slug, name, created_at) VALUES (?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(id, actor.orgId, project.slug, project.name, project.created_at),
    auditWrite(db, actor, id, "projects.create", id),
  ]);
  return project;
}

export async function renameProject(
  db: D1Database,
  actor: AuditActor,
  projectId: string,
  name: string,
) {
  await db.batch([
    db
      .prepare(`UPDATE projects SET name = ?3 WHERE id = ?1 AND org_id = ?2`)
      .bind(projectId, actor.orgId, name),
    auditWrite(db, actor, projectId, "projects.rename", projectId),
  ]);
  return getProject(db, actor.orgId, projectId);
}

export async function getApp(db: D1Database, projectId: string, appId: string): Promise<CloudApp> {
  const app = await db
    .prepare(
      `SELECT id, platform, bundle_id, ingest_key, ota_server, ota_channels FROM apps WHERE project_id = ?1 AND id = ?2`,
    )
    .bind(projectId, appId)
    .first<CloudApp>();
  if (!app) throw new HttpError(404, "App not found.");
  return app;
}

/** Store identity is unique across an installation, including when a producer registers it first. */
export async function registerApp(
  db: D1Database,
  actor: AuditActor,
  projectId: string,
  bundleId: string,
  platform: Platform,
): Promise<CloudApp> {
  const lookup = db
    .prepare(
      `SELECT project_id, id, platform, bundle_id, ingest_key, ota_server, ota_channels FROM apps
     WHERE bundle_id = ?1 AND platform = ?2`,
    )
    .bind(bundleId, platform);
  const existing = await lookup.first<CloudApp & { project_id: string }>();
  if (existing) return appInProject(existing, projectId);

  const id = prefixed(idPrefix.app, 16);
  const [insert] = await db.batch([
    db
      .prepare(
        `INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (bundle_id, platform) DO NOTHING`,
      )
      .bind(id, projectId, platform, bundleId, prefixed(idPrefix.ingestKey, 24), nowIso()),
    auditWrite(db, actor, projectId, "apps.register", id),
  ]);
  if (insert?.meta.changes) return getApp(db, projectId, id);
  return appInProject(await lookup.first<CloudApp & { project_id: string }>(), projectId);
}

function appInProject(
  row: (CloudApp & { project_id: string }) | null,
  projectId: string,
): CloudApp {
  if (!row || row.project_id !== projectId)
    throw new HttpError(403, "The app cannot be registered in this project.");
  const { project_id, ...app } = row;
  return app;
}

export function otaForApp(app: CloudApp): OtaSettings {
  return { server: app.ota_server, channels: JSON.parse(app.ota_channels) as string[] };
}

export async function setAppOta(
  db: D1Database,
  actor: AuditActor,
  projectId: string,
  appId: string,
  settings: OtaSettings,
): Promise<OtaSettings> {
  const parsed = otaSettings.safeParse(settings);
  if (!parsed.success) throw new HttpError(400, "Supply one to ten valid OTA channel names.");
  let server = null;
  if (parsed.data.server !== null) {
    const url = URL.parse(parsed.data.server);
    if (
      !url ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback(url))) ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      throw new HttpError(
        400,
        "Use an HTTPS OTA origin without credentials, path, query or fragment.",
      );
    }
    server = url.origin;
  }
  const channels = [...new Set(parsed.data.channels)];
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE apps SET ota_server = ?3, ota_channels = ?4 WHERE id = ?1 AND project_id = ?2`,
      )
      .bind(appId, projectId, server, JSON.stringify(channels)),
    auditWrite(db, actor, projectId, "ota.set", appId),
  ]);
  if (!update?.meta.changes) throw new HttpError(404, "App not found.");
  return { server, channels };
}

export type TokenTarget = { projectId: string } | { accountOrgId: string; userId: string };

export async function issueToken(
  db: D1Database,
  actor: AuditActor,
  target: TokenTarget,
  input: { name: string; scopes: Scope[]; tokenHash?: string },
  allowed: readonly Scope[],
): Promise<CreatedToken> {
  const scopes = [...new Set(input.scopes)];
  if (scopes.length === 0 || !scopes.every((scope) => allowed.includes(scope))) {
    throw new HttpError(403, "The requested scopes exceed the issuer's scopes.");
  }
  if ("accountOrgId" in target && !scopes.includes("admin")) {
    throw new HttpError(400, "Account tokens require the admin scope.");
  }
  const grant =
    "projectId" in target
      ? { projectId: target.projectId, createdBy: actor.userId }
      : { projectId: null, accountOrgId: target.accountOrgId, createdBy: target.userId };
  const { id, token } = await createApiToken(db, { ...grant, ...input, scopes, actor });
  return token ? { id, token } : { id };
}

function tokenTarget(target: TokenTarget): [string, string | null, string | null] {
  return "projectId" in target
    ? ["project_id = ?1 AND ?2 IS NULL", target.projectId, null]
    : ["account_org_id = ?1 AND created_by = ?2", target.accountOrgId, target.userId];
}

export async function tokensForTarget(db: D1Database, target: TokenTarget): Promise<CloudToken[]> {
  const [where, first, second] = tokenTarget(target);
  const { results } = await db
    .prepare(
      `SELECT id, name, prefix, scopes, created_at, last_used_at, revoked_at FROM api_tokens
     WHERE ${where} ORDER BY created_at DESC, id`,
    )
    .bind(first, second)
    .all<Omit<CloudToken, "scopes"> & { scopes: string }>();
  return results.map((row) => ({ ...row, scopes: parseScopes(row.scopes) }));
}

export async function revokeToken(
  db: D1Database,
  actor: AuditActor,
  target: TokenTarget,
  id: string,
): Promise<void> {
  const [where, first, second] = tokenTarget(target);
  const [result] = await db.batch([
    db
      .prepare(
        `UPDATE api_tokens SET revoked_at = ?4 WHERE ${where} AND id = ?3 AND revoked_at IS NULL`,
      )
      .bind(first, second, id, nowIso()),
    auditWrite(db, actor, "projectId" in target ? target.projectId : null, "tokens.revoke", id),
  ]);
  if (!result?.meta.changes) {
    const found = await db
      .prepare(`SELECT 1 FROM api_tokens WHERE ${where} AND id = ?3`)
      .bind(first, second, id)
      .first();
    if (!found) throw new HttpError(404, "Token not found.");
  }
}

export function artifactRetentionDays(env: Pick<Env, "ARTIFACT_RETENTION_DAYS">): number {
  return Number(env.ARTIFACT_RETENTION_DAYS ?? "30") || 30;
}

export function privacyPolicy(env: Env): CloudPrivacy {
  return {
    ...retention,
    artifactDays: artifactRetentionDays(env),
    sourceMapDays: sourceMapRetentionDays,
    installIdStorage: "per-app-hmac-sha256",
    consent: "device-config",
  };
}
