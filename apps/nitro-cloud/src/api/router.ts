import { handleManagement } from "./management.ts";
import { handleMcp } from "./mcp.ts";
import { downloadArtifact, reserveArtifact, uploadArtifact } from "./artifacts.ts";
import { devLogin, githubCallback, githubLogin, signOut } from "./auth.ts";
import { errorResponse, json, type Env } from "./http.ts";
import { ingestEvents } from "./ingest.ts";
import { putBuild, putSubmission, putUpdate } from "./reports.ts";
import { putSourceMap } from "./sourcemaps.ts";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const routes: [string, RegExp, (env: Env, request: Request, match: string[]) => Promise<Response>][] = [
  ["POST", /^\/v1\/ingest\/events$/, (env, request) => ingestEvents(env, request)],
  ["PUT", new RegExp(`^/v1/projects/(prj_[0-9a-z]{10,40})/builds/(${uuid})$`), (env, request, m) => putBuild(env, request, m[1]!, m[2]!)],
  ["PUT", new RegExp(`^/v1/builds/(${uuid})/submissions/(${uuid})$`), (env, request, m) => putSubmission(env, request, m[1]!, m[2]!)],
  ["PUT", new RegExp(`^/v1/projects/(prj_[0-9a-z]{10,40})/updates/(${uuid})$`), (env, request, m) => putUpdate(env, request, m[1]!, m[2]!)],
  ["PUT", /^\/v1\/projects\/(prj_[0-9a-z]{10,40})\/sourcemaps\/([0-9a-f]{64})$/, (env, request, m) => putSourceMap(env, request, m[1]!, m[2]!)],
  ["POST", new RegExp(`^/v1/builds/(${uuid})/artifacts$`), (env, request, m) => reserveArtifact(env, request, m[1]!)],
  ["PUT", /^\/v1\/artifacts\/(art_[0-9a-z]{20})\/content$/, (env, request, m) => uploadArtifact(env, request, m[1]!)],
  ["GET", /^\/artifacts\/(art_[0-9a-z]{20})\/download$/, (env, request, m) => downloadArtifact(env, request, m[1]!)],
  ["GET", /^\/auth\/github\/login$/, (env, request) => githubLogin(env, request)],
  ["GET", /^\/auth\/github\/callback$/, (env, request) => githubCallback(env, request)],
  ["GET", /^\/auth\/dev-login$/, (env, request) => devLogin(env, request)],
  ["POST", /^\/auth\/logout$/, (env, request) => signOut(env.DB, request)],
  ["GET", /^\/healthz$/, async () => json(200, { ok: true })],
];

/** Paths owned by the API. Everything else is rendered by TanStack Start. */
export function isApiPath(pathname: string): boolean {
  return pathname === "/mcp" || pathname === "/api/v1" || pathname.startsWith("/api/v1/") || pathname.startsWith("/v1/") || pathname.startsWith("/auth/") || pathname.startsWith("/artifacts/") || pathname === "/healthz";
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  try {
    if (url.pathname === "/mcp") return await handleMcp(env, request);
    if (url.pathname === "/api/v1" || url.pathname.startsWith("/api/v1/")) return await handleManagement(env, request, url);
    for (const [method, pattern, handler] of routes) {
      const match = pattern.exec(url.pathname);
      if (!match) continue;
      if (request.method !== method) return json(405, { error: "Method not allowed." }, { allow: method });
      return await handler(env, request, match);
    }
    return json(404, { error: "Not found." });
  } catch (error) {
    return errorResponse(error);
  }
}
