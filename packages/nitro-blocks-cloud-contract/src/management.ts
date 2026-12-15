import { z } from "zod";
import {
  appId,
  channel,
  idPrefix,
  platform,
  prefixedId,
  projectId,
  sha256,
  uuidV7,
} from "./ids.ts";
import { buildStatus } from "./reports.ts";

export const tokenScopes = ["read", "builds:write", "updates:write", "admin"] as const;
export type Scope = (typeof tokenScopes)[number];
export const tokenPattern = /^nct_[0-9a-z]{40}$/;
export const cloudName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{Cc}]+$/u);
export const cloudAppId = prefixedId(idPrefix.app);
export const cloudTokenId = prefixedId("tok_");
export const otaSettings = z.strictObject({
  server: z.string().max(512).nullable(),
  channels: z.array(channel).min(1).max(10),
});
export type OtaSettings = z.infer<typeof otaSettings>;
export const tokenFields = {
  name: cloudName,
  scopes: z.array(z.enum(tokenScopes)).min(1).max(tokenScopes.length),
};

export interface CloudProject {
  id: string;
  slug: string;
  name: string;
  created_at: string;
}

export interface CloudApp {
  id: string;
  platform: z.infer<typeof platform>;
  bundle_id: string;
  ingest_key: string;
  ota_server: string | null;
  ota_channels: string;
}

export interface CloudToken {
  id: string;
  name: string;
  prefix: string;
  scopes: Scope[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface CreatedToken {
  id: string;
  token?: string;
}

export interface CloudPrivacy {
  detailDays: number;
  aggregateDays: number;
  sourceMapDays: number;
  artifactDays: number;
  installIdStorage: "per-app-hmac-sha256";
  consent: "device-config";
}

function operation<S extends z.ZodRawShape>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  scope: Scope | readonly Scope[],
  description: string,
  shape: S,
) {
  return { method, path, scope, description, input: z.strictObject(shape) };
}

const project = { projectId };
const app = { ...project, appId: cloudAppId };
const optionalProject = { projectId: projectId.optional() };
const elevatedRead = ["read", "admin"] as const;

/** Shared REST routes and their MCP input contracts. Colon-prefixed path fields are string IDs. */
export const management = {
  projects_list: operation(
    "GET",
    "/projects",
    elevatedRead,
    "List projects visible to this token.",
    {},
  ),
  projects_create: operation(
    "POST",
    "/projects",
    "admin",
    "Create a project with an account token.",
    { name: cloudName },
  ),
  projects_rename: operation("PATCH", "/projects/:projectId", "admin", "Rename a project.", {
    ...project,
    name: cloudName,
  }),
  apps_list: operation(
    "GET",
    "/projects/:projectId/apps",
    elevatedRead,
    "List registered apps and public ingest keys.",
    project,
  ),
  apps_register: operation(
    "POST",
    "/projects/:projectId/apps",
    "admin",
    "Register a bundle ID and platform and return its public ingest key.",
    { ...project, bundleId: appId, platform },
  ),
  apps_ingest_key: operation(
    "GET",
    "/projects/:projectId/apps/:appId/ingest-key",
    elevatedRead,
    "Read an app's public ingest key.",
    app,
  ),
  ota_server_get: operation(
    "GET",
    "/projects/:projectId/apps/:appId/ota",
    elevatedRead,
    "Read the OTA origin and channels configured for an app.",
    app,
  ),
  ota_server_set: operation(
    "PUT",
    "/projects/:projectId/apps/:appId/ota",
    "admin",
    "Set an app's OTA origin and channels. Use null to clear the origin.",
    { ...app, ...otaSettings.shape },
  ),
  ota_sync: operation(
    "POST",
    "/projects/:projectId/ota/sync",
    "admin",
    "Refresh this project's OTA channel state.",
    project,
  ),
  tokens_list: operation(
    "GET",
    "/tokens",
    "admin",
    "List token metadata. Supply a project ID for project tokens, or omit it for your account tokens.",
    optionalProject,
  ),
  tokens_create: operation(
    "POST",
    "/tokens",
    "admin",
    "Create a scoped token using the SHA-256 digest of a locally generated nct_ token. Supply a project ID for a project token, or omit it for an account token.",
    { ...optionalProject, ...tokenFields, tokenHash: sha256.optional() },
  ),
  tokens_revoke: operation(
    "DELETE",
    "/tokens/:tokenId",
    "admin",
    "Revoke a token. Supply the project ID for a project token.",
    { ...optionalProject, tokenId: cloudTokenId },
  ),
  builds_list: operation(
    "GET",
    "/projects/:projectId/builds",
    elevatedRead,
    "List recent build attempts with optional platform and status filters.",
    { ...project, platform: platform.optional(), status: buildStatus.optional() },
  ),
  build_get: operation(
    "GET",
    "/projects/:projectId/builds/:buildId",
    elevatedRead,
    "Read a build, runtime, submissions and artifact metadata.",
    { ...project, buildId: uuidV7 },
  ),
  submissions_list: operation(
    "GET",
    "/projects/:projectId/submissions",
    elevatedRead,
    "List recent store submissions.",
    project,
  ),
  updates_list: operation(
    "GET",
    "/projects/:projectId/updates",
    elevatedRead,
    "List OTA publications, channel state and adoption counts.",
    project,
  ),
  update_get: operation(
    "GET",
    "/projects/:projectId/updates/:updateId",
    elevatedRead,
    "Read an OTA publication and its adoption data.",
    { ...project, updateId: uuidV7 },
  ),
  health_get: operation(
    "GET",
    "/projects/:projectId/health",
    elevatedRead,
    "Read launch health, failures and recent sessions.",
    project,
  ),
  crashes_list: operation(
    "GET",
    "/projects/:projectId/crashes",
    elevatedRead,
    "List crash groups, crash-free rates and breakdowns.",
    project,
  ),
  crash_get: operation(
    "GET",
    "/projects/:projectId/apps/:appId/crashes/:groupId",
    elevatedRead,
    "Read a crash group and its latest stack with symbolicated frames where available.",
    { ...app, groupId: z.string().regex(/^[0-9a-f]{16}$/) },
  ),
  privacy_get: operation(
    "GET",
    "/projects/:projectId/privacy",
    elevatedRead,
    "Read the effective retention, consent and install identity policy.",
    project,
  ),
} as const;

export type ManagementOperation = keyof typeof management;
export type ManagementInput<K extends ManagementOperation> = z.infer<
  (typeof management)[K]["input"]
>;
export const managementOperations = Object.keys(management) as ManagementOperation[];
