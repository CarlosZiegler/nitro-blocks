import {
  management,
  managementOperations,
  type ManagementInput,
  type ManagementOperation,
  type ManagementResult,
} from "nitro-blocks-cloud-contract";
import { readCrash, readCrashes, readHealth, readUpdate } from "../data/diagnostics.ts";
import {
  createProject,
  getApp,
  issueToken,
  otaForApp,
  privacyPolicy,
  registerApp,
  renameProject,
  revokeToken,
  setAppOta,
  tokensForTarget,
  type TokenTarget,
} from "../data/management.ts";
import {
  getBuildDetail,
  getProject,
  listApps,
  listBuilds,
  listChannels,
  listProjects,
  listSubmissions,
} from "../data/queries.ts";
import { requireScope, tokenFromRequest, type TokenPrincipal } from "./auth.ts";
import { HttpError, json, readJson, type Env } from "./http.ts";
import { syncAll } from "./ota-sync.ts";

interface Context {
  env: Env;
  principal: TokenPrincipal;
}

function found<T>(value: T | null, label: string): T {
  if (value === null) throw new HttpError(404, `${label} not found.`);
  return value;
}

async function requireProject({ env, principal }: Context, projectId: string) {
  if (principal.projectId && principal.projectId !== projectId)
    throw new HttpError(404, "Project not found.");
  return found(await getProject(env.DB, principal.orgId, projectId), "Project");
}

function getTokenTarget(ctx: Context, projectId: string | undefined): TokenTarget {
  if (projectId) return { projectId };
  if (ctx.principal.projectId || !ctx.principal.userId)
    throw new HttpError(403, "Use an account token or supply your project ID.");
  return { accountOrgId: ctx.principal.orgId, userId: ctx.principal.userId };
}

type Handlers = {
  [K in ManagementOperation]: (
    ctx: Context,
    input: ManagementInput<K>,
  ) => ManagementResult<K> | Promise<ManagementResult<K>>;
};

const handlers: Handlers = {
  async projects_list({ env, principal }) {
    if (!principal.projectId) return listProjects(env.DB, principal.orgId);
    const project = await getProject(env.DB, principal.orgId, principal.projectId);
    return project ? [project] : [];
  },
  projects_create({ env, principal }, input) {
    if (principal.projectId)
      throw new HttpError(403, "Creating a project requires an account token.");
    return createProject(env.DB, principal, input.name);
  },
  async projects_rename({ env, principal }, input) {
    return found(await renameProject(env.DB, principal, input.projectId, input.name), "Project");
  },
  apps_list: ({ env }, input) => listApps(env.DB, input.projectId),
  apps_register: ({ env, principal }, input) =>
    registerApp(env.DB, principal, input.projectId, input.bundleId, input.platform),
  async apps_ingest_key({ env }, input) {
    const app = await getApp(env.DB, input.projectId, input.appId);
    return { ingestKey: app.ingest_key };
  },
  async ota_server_get({ env }, input) {
    return otaForApp(await getApp(env.DB, input.projectId, input.appId));
  },
  ota_server_set: ({ env, principal }, { projectId, appId, ...settings }) =>
    setAppOta(env.DB, principal, projectId, appId, settings),
  ota_sync: ({ env, principal }, { projectId }) => syncAll(env, fetch, projectId, principal),
  async tokens_list(ctx, input) {
    return tokensForTarget(ctx.env.DB, getTokenTarget(ctx, input.projectId));
  },
  async tokens_create(ctx, input) {
    return issueToken(
      ctx.env.DB,
      ctx.principal,
      getTokenTarget(ctx, input.projectId),
      input,
      ctx.principal.scopes,
    );
  },
  async tokens_revoke(ctx, input) {
    await revokeToken(
      ctx.env.DB,
      ctx.principal,
      getTokenTarget(ctx, input.projectId),
      input.tokenId,
    );
    return { ok: true };
  },
  builds_list: ({ env }, input) => listBuilds(env.DB, input.projectId, input),
  async build_get({ env }, input) {
    return found(await getBuildDetail(env.DB, input.projectId, input.buildId), "Build");
  },
  submissions_list: ({ env }, input) => listSubmissions(env.DB, input.projectId),
  updates_list: ({ env }, input) => listChannels(env.DB, input.projectId),
  async update_get({ env }, input) {
    return found(await readUpdate(env.DB, input.projectId, input.updateId), "Update");
  },
  health_get: ({ env }, input) => readHealth(env.DB, input.projectId),
  crashes_list: ({ env }, input) => readCrashes(env.DB, input.projectId),
  async crash_get({ env }, input) {
    return found(
      await readCrash(env.DB, input.projectId, input.appId, input.groupId),
      "Crash group",
    );
  },
  privacy_get: ({ env }) => privacyPolicy(env),
};

export async function runManagement<K extends ManagementOperation>(
  ctx: Context,
  name: K,
  raw: unknown,
) {
  const operation = management[name];
  requireScope(ctx.principal, operation.scope);
  const parsed = operation.input.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, `Invalid input for ${name}.`);
  const input = parsed.data as ManagementInput<K>;
  if ("projectId" in input && typeof input.projectId === "string")
    await requireProject(ctx, input.projectId);
  return await handlers[name](ctx, input);
}

const routes = managementOperations.map((name) => ({
  name,
  method: management[name].method,
  pattern: new RegExp(
    `^/api/v1${management[name].path.replace(/:(\w+)/g, "(?<$1>[0-9A-Za-z_-]+)")}$`,
  ),
}));

export async function handleManagement(env: Env, request: Request, url: URL): Promise<Response> {
  const matches = routes.flatMap((route) => {
    const match = route.pattern.exec(url.pathname);
    return match ? [{ ...route, params: match.groups ?? {} }] : [];
  });
  const selected = matches.find((route) => route.method === request.method);
  if (!selected) {
    return matches.length
      ? json(
          405,
          { error: "Method not allowed." },
          { allow: matches.map((route) => route.method).join(", ") },
        )
      : json(404, { error: "Not found." });
  }
  const principal = await tokenFromRequest(env, request);
  const query = selected.method === "GET" || selected.method === "DELETE";
  const values = query ? Object.fromEntries(url.searchParams) : await readJson(request, 8 * 1024);
  if (
    !values ||
    typeof values !== "object" ||
    Array.isArray(values) ||
    Object.keys(selected.params).some((key) => Object.hasOwn(values, key)) ||
    (query && Object.keys(values).length !== url.searchParams.size)
  ) {
    throw new HttpError(400, "Supply each input once and put path parameters only in the path.");
  }
  const result = await runManagement({ env, principal }, selected.name, {
    ...values,
    ...selected.params,
  });
  return json(selected.method === "POST" && selected.name !== "ota_sync" ? 201 : 200, result);
}
