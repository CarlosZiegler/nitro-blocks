import { auditWrite } from "../data/audit.ts";
import { artifactRetentionDays } from "../data/management.ts";
import { prefixed, sha256Pattern, toHex } from "nitro-blocks-cloud-contract";
import { z } from "zod";
import { authenticateToken, viewerFromRequest } from "./auth.ts";
import { HttpError, json, nowIso, readJson, type Env } from "./http.ts";

/** Workers accept request bodies up to 100 MB on the paid plan; larger files need multipart (week 2). */
export const maxArtifactBytes = 95 * 1024 * 1024;
const linkLifetimeMs = 24 * 60 * 60 * 1000;

const reservation = z.object({
  kind: z.enum(["ipa", "aab", "apk", "app"]),
  fileName: z.string().regex(/^[A-Za-z0-9._ -]{1,200}$/),
  size: z.int().min(1).max(maxArtifactBytes),
  sha256: z.string().regex(sha256Pattern),
});

async function projectOfBuild(db: D1Database, buildId: string): Promise<string | undefined> {
  const row = await db
    .prepare(`SELECT a.project_id FROM builds b JOIN apps a ON a.id = b.app_id WHERE b.id = ?1`)
    .bind(buildId)
    .first<{ project_id: string }>();
  return row?.project_id;
}

/** POST /v1/builds/{buildId}/artifacts reserves a private object for one file. */
export async function reserveArtifact(env: Env, request: Request, buildId: string): Promise<Response> {
  const principal = await authenticateToken(env, request, "builds:write");
  const project = await projectOfBuild(env.DB, buildId);
  if (!project) throw new HttpError(404, "Report the build before its artifact.");
  if (project !== principal.projectId) throw new HttpError(403, "The build belongs to another project.");
  const parsed = reservation.safeParse(await readJson(request, 4096));
  if (!parsed.success) throw new HttpError(400, "Expected kind, fileName, size and sha256.");
  const id = prefixed("art_", 20);
  const days = artifactRetentionDays(env);
  await env.DB.batch([env.DB
    .prepare(
      `INSERT INTO artifacts (id, build_id, kind, file_name, size, sha256, r2_key, status, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'pending', ?8, ?9)`,
    )
    .bind(
      id,
      buildId,
      parsed.data.kind,
      parsed.data.fileName,
      parsed.data.size,
      parsed.data.sha256,
      `builds/${buildId}/${id}`,
      nowIso(),
      new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
    ),
    auditWrite(env.DB, principal, project, "artifacts.reserve", id),
  ]);
  return json(201, { artifactId: id, uploadUrl: `/v1/artifacts/${id}/content` });
}

/**
 * PUT /v1/artifacts/{id}/content streams the file into R2. R2 checks the SHA-256 given at
 * reservation and the size is compared afterwards; only then is the artifact marked complete.
 */
export async function uploadArtifact(
  env: Pick<Env, "DB"> & { ARTIFACTS: Pick<R2Bucket, "put" | "delete"> },
  request: Request,
  artifactId: string,
): Promise<Response> {
  const principal = await authenticateToken(env, request, "builds:write");
  const row = await env.DB
    .prepare(
      `SELECT ar.r2_key, ar.size, ar.sha256, ar.status, ar.file_name, ar.expires_at, a.project_id FROM artifacts ar
       JOIN builds b ON b.id = ar.build_id JOIN apps a ON a.id = b.app_id WHERE ar.id = ?1`,
    )
    .bind(artifactId)
    .first<{ r2_key: string; size: number; sha256: string; status: string; file_name: string; expires_at: string; project_id: string }>();
  if (!row) throw new HttpError(404, "Unknown artifact.");
  if (row.project_id !== principal.projectId) throw new HttpError(403, "The artifact belongs to another project.");
  if (row.expires_at <= nowIso()) throw new HttpError(404, "The artifact reservation expired.");
  if (row.status === "complete") return json(200, { artifactId, status: "complete" });
  if (Number(request.headers.get("content-length")) !== row.size || !request.body) {
    throw new HttpError(400, "Content-Length must equal the reserved size.");
  }
  let stored: R2Object;
  try {
    stored = await env.ARTIFACTS.put(row.r2_key, request.body, {
      sha256: row.sha256,
      httpMetadata: { contentType: "application/octet-stream", contentDisposition: `attachment; filename="${row.file_name}"` },
    });
  } catch {
    throw new HttpError(400, "The upload does not match the reserved checksum.");
  }
  if (stored.size !== row.size) {
    await env.ARTIFACTS.delete(row.r2_key);
    throw new HttpError(400, "The upload does not match the reserved size.");
  }
  const now = nowIso();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE artifacts SET status = 'complete', completed_at = ?2 WHERE id = ?1 AND expires_at > ?2`)
      .bind(artifactId, now),
    auditWrite(env.DB, principal, principal.projectId, "artifacts.upload", artifactId),
    // An upload started before expiry can finish after the cron has already deleted its row and object.
    env.DB.prepare(`INSERT INTO artifact_deletions (r2_key, expired_at, retry_at)
       SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM artifacts WHERE id = ?4 AND expires_at > ?3)
       ON CONFLICT (r2_key) DO UPDATE SET retry_at = excluded.retry_at, revision = excluded.revision`)
      .bind(row.r2_key, row.expires_at, now, artifactId),
  ]);
  if (results[0]?.meta.changes === 0) throw new HttpError(404, "The artifact reservation expired.");
  return json(200, { artifactId, status: "complete" });
}

async function linkKey(env: Env): Promise<CryptoKey> {
  if (!env.INSTALL_HASH_SALT) throw new HttpError(503, "Artifact links are not configured.");
  const material = new TextEncoder().encode(`artifact-link:${env.INSTALL_HASH_SALT}`);
  return crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** A download link valid for 24 hours, for QR codes and testers without a dashboard session. */
export async function signedArtifactPath(env: Env, artifactId: string, now = Date.now()): Promise<string> {
  const expires = now + linkLifetimeMs;
  const mac = await crypto.subtle.sign("HMAC", await linkKey(env), new TextEncoder().encode(`${artifactId}.${expires}`));
  return `/artifacts/${artifactId}/download?expires=${expires}&sig=${toHex(new Uint8Array(mac))}`;
}

async function validLink(env: Env, artifactId: string, url: URL, now: number): Promise<boolean> {
  const expires = Number(url.searchParams.get("expires"));
  const sig = url.searchParams.get("sig") ?? "";
  if (!Number.isInteger(expires) || expires < now || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const bytes = Uint8Array.from(sig.match(/../g)!.map((pair) => Number.parseInt(pair, 16)));
  return crypto.subtle.verify("HMAC", await linkKey(env), bytes, new TextEncoder().encode(`${artifactId}.${expires}`));
}

/** GET /artifacts/{id}/download with a dashboard session or a valid signed link. */
export async function downloadArtifact(env: Env, request: Request, artifactId: string, now = Date.now()): Promise<Response> {
  const url = new URL(request.url);
  const viewer = await viewerFromRequest(env, request);
  if (!viewer && !(await validLink(env, artifactId, url, now))) {
    throw new HttpError(403, "The link expired or is not valid.");
  }
  const row = await env.DB
    .prepare(
      `SELECT a.r2_key, a.file_name, p.org_id
       FROM artifacts a JOIN builds b ON b.id = a.build_id JOIN apps ON apps.id = b.app_id
       JOIN projects p ON p.id = apps.project_id
       WHERE a.id = ?1 AND a.status = 'complete' AND a.expires_at > ?2`,
    )
    .bind(artifactId, nowIso(now))
    .first<{ r2_key: string; file_name: string; org_id: string }>();
  if (!row) throw new HttpError(404, "The artifact is not available.");
  if (viewer && viewer.orgId !== row.org_id && !(await validLink(env, artifactId, url, now))) {
    throw new HttpError(404, "The artifact is not available.");
  }
  const object = await env.ARTIFACTS.get(row.r2_key);
  if (!object) throw new HttpError(404, "The artifact is not available.");
  return new Response(object.body, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(object.size),
      "content-disposition": `attachment; filename="${row.file_name}"`,
      "cache-control": "private, no-store",
    },
  });
}
