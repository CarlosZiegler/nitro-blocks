import {
  countMappings,
  mappingsFit,
  maxSourceMapBytes,
  maxSourceMapLines,
  maxSourceMapSegments,
  sourceMapUpload,
} from "nitro-blocks-cloud-contract";
import { authenticateToken } from "./auth.ts";
import { HttpError, json, nowIso, readJson, type Env } from "./http.ts";
import { auditWrite } from "../data/audit.ts";
import { registerApp } from "../data/management.ts";
import { forgetSourceMap, sourceMapKey } from "./symbolicate.ts";

/**
 * PUT /v1/projects/{projectId}/sourcemaps/{bundleSha256}: the map of one Release bundle, from
 * bytecode offsets to the TypeScript sources. nitro-ship sends it per build (embedded bundle) and
 * per OTA update. Idempotent: the same digest replaces the stored map.
 */
export async function putSourceMap(env: Env, request: Request, projectId: string, bundleSha256: string): Promise<Response> {
  const principal = await authenticateToken(env, request, ["builds:write", "updates:write"]);
  if (principal.projectId !== projectId) throw new HttpError(403, "The token belongs to another project.");
  const parsed = sourceMapUpload.safeParse(await readJson(request, maxSourceMapBytes));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `Invalid source map upload at ${issue?.path.join(".") || "$"}.`);
  }
  const upload = parsed.data;
  if (upload.bundleSha256 !== bundleSha256) throw new HttpError(400, "The bundle digest in the path and the body differ.");
  // Validated without decoding: a decoded map is several times larger than its JSON.
  let counts: { lines: number; segments: number };
  try {
    counts = countMappings(upload.map.mappings);
  } catch {
    throw new HttpError(400, "The source map mappings cannot be decoded.");
  }
  if (!mappingsFit(counts)) {
    throw new HttpError(
      413,
      `A source map can have at most ${maxSourceMapLines} generated lines and ${maxSourceMapSegments} mappings.`,
    );
  }
  const appId = (await registerApp(env.DB, principal, principal.projectId, upload.appId, upload.platform)).id;
  const [build, update] = await env.DB.batch([
    env.DB.prepare(`SELECT app_id FROM builds WHERE id = ?1`).bind(upload.buildId ?? ""),
    env.DB.prepare(`SELECT app_id FROM updates WHERE id = ?1`).bind(upload.updateId ?? ""),
  ]);
  const owner = (result: D1Result | undefined) => (result?.results[0] as { app_id: string } | undefined)?.app_id;
  if ([owner(build), owner(update)].some((id) => id !== undefined && id !== appId)) {
    throw new HttpError(409, "The build or update belongs to another app.");
  }
  const key = sourceMapKey(appId, bundleSha256);
  const body = new TextEncoder().encode(JSON.stringify(upload.map));
  await env.ARTIFACTS.put(key, body, { httpMetadata: { contentType: "application/json" } });
  const existing = await env.DB
    .prepare(`SELECT 1 AS found FROM source_maps WHERE app_id = ?1 AND bundle_sha256 = ?2`)
    .bind(appId, bundleSha256)
    .first<{ found: number }>();
  await env.DB.batch([env.DB
    .prepare(
      `INSERT INTO source_maps (app_id, bundle_sha256, build_id, update_id, r2_key, size, uploaded_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT (app_id, bundle_sha256) DO UPDATE SET
         build_id = coalesce(excluded.build_id, source_maps.build_id),
         update_id = coalesce(excluded.update_id, source_maps.update_id),
         r2_key = excluded.r2_key, size = excluded.size, uploaded_at = excluded.uploaded_at`,
    )
    .bind(appId, bundleSha256, upload.buildId ?? null, upload.updateId ?? null, key, body.byteLength, nowIso()),
    auditWrite(env.DB, principal, projectId, "sourcemaps.upload", bundleSha256),
    // A pending deletion of an older copy under the same key must not remove the new one.
    env.DB.prepare(`DELETE FROM artifact_deletions WHERE r2_key = ?1`).bind(key),
  ]);
  forgetSourceMap(appId, bundleSha256);
  return json(existing ? 200 : 201, { appId, bundleSha256, size: body.byteLength });
}
