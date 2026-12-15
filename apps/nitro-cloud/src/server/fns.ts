import { redirect, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { env as workerEnv } from "cloudflare:workers";
import { cloudName, idPrefix, tokenFields } from "nitro-blocks-cloud-contract";
import { signedArtifactPath } from "../api/artifacts.ts";
import { allScopes, devLoginEnabled, viewerFromRequest, type Role, type Viewer } from "../api/auth.ts";
import { type Env } from "../api/http.ts";
import { syncAll } from "../api/ota-sync.ts";
import {
  getBuildDetail,
  getOverview,
  getProject,
  latestUpdates,
  listApps,
  countBuildsByStatus,
  listBuilds,
  listChannels,
  listProjects,
  listSubmissions,
} from "../data/queries.ts";
import { readCrash, readCrashes, readHealth, readUpdate } from "../data/diagnostics.ts";
import { createProject as addProject, issueToken, privacyPolicy, revokeToken as removeToken, setAppOta, tokensForTarget } from "../data/management.ts";
import { parseCrashGroupParam } from "../lib/crash.ts";
import {
  activeDevices,
  adoptionCurves,
  buildTrend,
  launchTrend,
  leadTimes,
  launchHealth,
} from "../data/trends.ts";

const env = workerEnv as unknown as Env;
const rank: Record<Role, number> = { viewer: 0, publisher: 1, admin: 2 };

async function currentViewer(): Promise<Viewer | undefined> {
  return viewerFromRequest(env, getRequest());
}

async function requireViewer(role: Role = "viewer"): Promise<Viewer> {
  const viewer = await currentViewer();
  if (!viewer) throw redirect({ to: "/login" });
  if (rank[viewer.role] < rank[role]) throw new Error("Your role does not allow this action.");
  return viewer;
}

/** Mutations also check that the request came from this origin. */
function requireSameOrigin() {
  const request = getRequest();
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new Error("Cross-origin request refused.");
}

async function requireProject(projectId: string, role: Role = "viewer") {
  const viewer = await requireViewer(role);
  const project = await getProject(env.DB, viewer.orgId, projectId);
  if (!project) throw notFound();
  return { viewer, project };
}

const projectInput = (input: { projectId: string }) => {
  if (typeof input?.projectId !== "string" || !input.projectId.startsWith(idPrefix.project)) throw new Error("Bad project.");
  return { projectId: input.projectId };
};

export const getSession = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await currentViewer();
  return {
    viewer: viewer ?? null,
    projects: viewer ? await listProjects(env.DB, viewer.orgId) : [],
    devLogin: devLoginEnabled(env, getRequest()),
    github: Boolean(env.GITHUB_CLIENT_ID),
  };
});

export const loadProject = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    const { viewer, project } = await requireProject(data.projectId);
    // `now` anchors relative times so the server render and hydration agree.
    return { viewer, project, projects: await listProjects(env.DB, viewer.orgId), now: Date.now() };
  });

export const loadOverview = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const now = Date.now();
    const [overview, launches, builds, leads, latest, health, devices] = await Promise.all([
      getOverview(env.DB, data.projectId, now),
      launchTrend(env.DB, data.projectId, { days: 30, now }),
      buildTrend(env.DB, data.projectId, { days: 30, now }),
      leadTimes(env.DB, data.projectId, { days: 30, now }),
      latestUpdates(env.DB, data.projectId),
      launchHealth(env.DB, data.projectId, { days: 7, now }),
      activeDevices(env.DB, data.projectId, { days: 7, now }),
    ]);
    return {
      ...overview,
      now,
      launches,
      buildDays: builds.days,
      runs: builds.runs,
      leads,
      health,
      devices,
      latest: latest.map((update) => ({ ...update })),
      adoption: await adoptionCurves(env.DB, latest, now),
    };
  });

export const loadBuilds = createServerFn({ method: "GET" })
  .validator((input: { projectId: string; platform?: string; status?: string }) => ({
    ...projectInput(input),
    platform: input.platform === "ios" || input.platform === "android" ? input.platform : undefined,
    status: ["running", "succeeded", "failed", "canceled"].includes(input.status ?? "") ? input.status : undefined,
  }))
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const now = Date.now();
    const [builds, trend, statusCounts, leads] = await Promise.all([
      listBuilds(env.DB, data.projectId, { platform: data.platform, status: data.status }),
      buildTrend(env.DB, data.projectId, { days: 30, platform: data.platform, now }),
      countBuildsByStatus(env.DB, data.projectId, data.platform),
      leadTimes(env.DB, data.projectId, { days: 30, now }),
    ]);
    return { builds, trend, statusCounts, leads, now };
  });

export const loadBuild = createServerFn({ method: "GET" })
  .validator((input: { projectId: string; buildId: string }) => ({ ...projectInput(input), buildId: String(input.buildId) }))
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const detail = await getBuildDetail(env.DB, data.projectId, data.buildId);
    if (!detail) throw notFound();
    const origin = new URL(getRequest().url).origin;
    const links = await Promise.all(
      detail.artifacts
        .filter((artifact) => artifact.status === "complete")
        .map(async (artifact) => ({ id: artifact.id, url: origin + (await signedArtifactPath(env, artifact.id)) })),
    );
    return { ...detail, links };
  });

export const loadSubmissions = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const now = Date.now();
    const [submissions, leads] = await Promise.all([
      listSubmissions(env.DB, data.projectId),
      leadTimes(env.DB, data.projectId, { days: 30, now }),
    ]);
    return { submissions, leads, now };
  });

export const loadChannels = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const channels = await listChannels(env.DB, data.projectId);
    // Rollout curves for the three newest publications of each channel.
    const recent = channels.updates.filter(
      (update, _, all) =>
        all.filter((other) => other.app_id === update.app_id && other.channel === update.channel && other.sequence > update.sequence)
          .length < 3,
    );
    return { ...channels, curves: await adoptionCurves(env.DB, recent) };
  });

export const loadUpdate = createServerFn({ method: "GET" })
  .validator((input: { projectId: string; updateId: string }) => ({ ...projectInput(input), updateId: String(input.updateId) }))
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const detail = await readUpdate(env.DB, data.projectId, data.updateId);
    if (!detail) throw notFound();
    return detail;
  });

export const loadHealth = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    return readHealth(env.DB, data.projectId);
  });

export const loadCrashes = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    return readCrashes(env.DB, data.projectId);
  });

export const loadCrashGroup = createServerFn({ method: "GET" })
  .validator((input: { projectId: string; groupId: string }) => {
    const parsed = parseCrashGroupParam(String(input.groupId));
    if (!parsed) throw notFound();
    return { ...projectInput(input), ...parsed };
  })
  .handler(async ({ data }) => {
    await requireProject(data.projectId);
    const detail = await readCrash(env.DB, data.projectId, data.appId, data.groupId);
    if (!detail) throw notFound();
    return detail;
  });

export const loadSettings = createServerFn({ method: "GET" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    const { viewer } = await requireProject(data.projectId);
    const [apps, tokens] = await Promise.all([listApps(env.DB, data.projectId), tokensForTarget(env.DB, data)]);
    return { apps, tokens, role: viewer.role, otaToken: Boolean(env.OTA_ADMIN_TOKEN && env.OTA_ADMIN_ORIGINS), privacy: privacyPolicy(env) };
  });

export const createProject = createServerFn({ method: "POST" })
  .validator((input: { name: string }) => ({ name: cloudName.parse(input.name) }))
  .handler(async ({ data }) => {
    requireSameOrigin();
    const viewer = await requireViewer("admin");
    const project = await addProject(env.DB, viewer, data.name);
    return { projectId: project.id };
  });

const tokenInput = (input: { name: string; scopes: string[] }) => ({
  name: tokenFields.name.parse(input.name),
  scopes: tokenFields.scopes.parse(input.scopes),
});

export const createToken = createServerFn({ method: "POST" })
  .validator((input: { projectId: string; name: string; scopes: string[] }) => ({ ...projectInput(input), ...tokenInput(input) }))
  .handler(async ({ data }) => {
    requireSameOrigin();
    const { viewer } = await requireProject(data.projectId, "admin");
    return issueToken(env.DB, viewer, data, data, allScopes);
  });

export const revokeToken = createServerFn({ method: "POST" })
  .validator((input: { projectId: string; tokenId: string }) => ({ ...projectInput(input), tokenId: String(input.tokenId) }))
  .handler(async ({ data }) => {
    requireSameOrigin();
    const { viewer } = await requireProject(data.projectId, "admin");
    await removeToken(env.DB, viewer, data, data.tokenId);
    return { ok: true };
  });

function accountTarget(viewer: Viewer) {
  return { accountOrgId: viewer.orgId, userId: viewer.userId };
}

export const loadAccountTokens = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await currentViewer();
  return viewer?.role === "admin" ? tokensForTarget(env.DB, accountTarget(viewer)) : [];
});

export const createAccountToken = createServerFn({ method: "POST" })
  .validator(tokenInput)
  .handler(async ({ data }) => {
    requireSameOrigin();
    const viewer = await requireViewer("admin");
    return issueToken(env.DB, viewer, accountTarget(viewer), data, allScopes);
  });

export const revokeAccountToken = createServerFn({ method: "POST" })
  .validator((input: { tokenId: string }) => ({ tokenId: String(input.tokenId) }))
  .handler(async ({ data }) => {
    requireSameOrigin();
    const viewer = await requireViewer("admin");
    await removeToken(env.DB, viewer, accountTarget(viewer), data.tokenId);
  });

export const updateAppOta = createServerFn({ method: "POST" })
  .validator((input: { projectId: string; appId: string; otaServer: string; channels: string }) => ({
    ...projectInput(input),
    appId: String(input.appId),
    server: input.otaServer.trim() || null,
    channels: input.channels.split(",").map((channel) => channel.trim()).filter(Boolean),
  }))
  .handler(async ({ data }) => {
    requireSameOrigin();
    const { viewer } = await requireProject(data.projectId, "admin");
    await setAppOta(env.DB, viewer, data.projectId, data.appId, { server: data.server, channels: data.channels });
    return { ok: true };
  });

export const syncChannels = createServerFn({ method: "POST" })
  .validator(projectInput)
  .handler(async ({ data }) => {
    requireSameOrigin();
    const { viewer } = await requireProject(data.projectId, "publisher");
    return syncAll(env, fetch, data.projectId, viewer);
  });
