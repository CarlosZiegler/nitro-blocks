import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { githubCallback, githubLogin, viewerFromRequest } from "../src/api/auth.ts";
import type { Env } from "../src/api/http.ts";
import { handleApi } from "../src/api/router.ts";
import { seedProject, setupTimeout, startCloud, type TestCloud } from "./support.ts";

const origin = "https://cloud.example.test";
const local = "http://127.0.0.1:8790";
const ownerId = 879_000_001;
const memberId = 879_000_002;
const formerLogin = "owner-before-rename";
let cloud: TestCloud;
let env: Env;

beforeAll(async () => {
  cloud = await startCloud({ bindings: { ADMIN_GITHUB_IDS: String(ownerId) } });
  env = {
    DB: cloud.db,
    ARTIFACTS: cloud.bucket,
    GITHUB_CLIENT_ID: "test-client",
    GITHUB_CLIENT_SECRET: "test-secret",
  };
}, setupTimeout);
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM organizations"),
    env.DB.prepare("DELETE FROM users"),
    env.DB.prepare("DELETE FROM oauth_states"),
  ]);
});
afterAll(() => cloud?.dispose());

async function login(bindings: Record<string, string>, id: number, login: string) {
  const configured = { ...env, ...bindings };
  const start = await githubLogin(configured, new Request(`${origin}/auth/github/login`));
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  const cookie = start.headers.get("set-cookie")!.split(";")[0]!;
  const provider = Object.assign(async (input: string | URL | Request) => {
    if (String(input) === "https://github.com/login/oauth/access_token") {
      return Response.json({ access_token: "mock-token" });
    }
    if (String(input) !== "https://api.github.com/user") throw new Error("Unexpected OAuth request.");
    return Response.json({ id, login, name: "Test profile", avatar_url: "https://images.example.test/avatar.png" });
  }, { preconnect: fetch.preconnect });
  return githubCallback(configured, new Request(`${origin}/auth/github/callback?code=test-code&state=${state}`, {
    headers: { cookie },
  }), provider);
}

function sessionRequest(response: Response, url = origin) {
  const cookie = response.headers.getSetCookie().find((entry) => /^(?:__Host-)?nc_session=/.test(entry));
  expect(cookie).toBeDefined();
  return new Request(url, { headers: { cookie: cookie!.split(";")[0]! } });
}

async function admissionRows() {
  return (await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM organizations) AS organizations,
    (SELECT COUNT(*) FROM memberships) AS memberships,
    (SELECT COUNT(*) FROM web_sessions) AS sessions`).first())!;
}

test("the configured GitHub ID retains administrator access after a login rename", async () => {
  const bindings = { ADMIN_GITHUB_IDS: ` ${ownerId}, invalid, 879000003 ` };
  const first = await login(bindings, ownerId, formerLogin);
  expect(first.status).toBe(302);
  const before = await viewerFromRequest({ ...env, ...bindings }, sessionRequest(first));
  expect(before).toMatchObject({ login: formerLogin, role: "admin" });

  const renamed = await login(bindings, ownerId, "owner-after-rename");
  expect(renamed.status).toBe(302);
  expect(await viewerFromRequest({ ...env, ...bindings }, sessionRequest(renamed))).toMatchObject({
    userId: before!.userId, login: "owner-after-rename", role: "admin",
  });
  const reassigned = await login(bindings, memberId, formerLogin);
  expect(reassigned.status).toBe(403);
  expect(await admissionRows()).toEqual({ users: 1, organizations: 1, memberships: 1, sessions: 2 });
});

test("simultaneous first sign-ins provision one admin and two sessions", async () => {
  const bindings = { ADMIN_GITHUB_IDS: String(ownerId) };
  const responses = await Promise.all([login(bindings, ownerId, "owner"), login(bindings, ownerId, "owner")]);
  for (const response of responses) {
    expect(response.status).toBe(302);
    expect(await viewerFromRequest({ ...env, ...bindings }, sessionRequest(response))).toMatchObject({ role: "admin" });
  }
  expect(await admissionRows()).toEqual({ users: 1, organizations: 1, memberships: 1, sessions: 2 });
});

test("an uninvited account gets an HTML 403 with no identity, organization, membership, or session writes", async () => {
  const response = await login({}, memberId, "uninvited");
  expect(response.status).toBe(403);
  expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.getSetCookie()).toEqual([
    "__Host-nc_oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
  ]);
  const page = await response.text();
  expect(page).toContain("<h1>Access required</h1>");
  expect(page).toContain('href="/login"');
  expect(page).not.toContain("uninvited");
  expect(await admissionRows()).toEqual({ users: 0, organizations: 0, memberships: 0, sessions: 0 });
});

test("an existing user without a membership is denied and their stored profile stays unchanged", async () => {
  await login({ ADMIN_GITHUB_IDS: String(ownerId) }, ownerId, "owner");
  await env.DB.prepare(`INSERT INTO users (id, github_id, login, created_at)
    VALUES ('usr_uninvited', ?1, 'old-profile', '2026-01-01')`).bind(memberId).run();
  expect((await login({}, memberId, "new-profile")).status).toBe(403);
  expect(await env.DB.prepare(`SELECT login, name, avatar_url, last_login_at FROM users WHERE github_id = ?1`)
    .bind(memberId).first()).toEqual({ login: "old-profile", name: null, avatar_url: null, last_login_at: null });
  expect(await admissionRows()).toEqual({ users: 2, organizations: 1, memberships: 1, sessions: 1 });
});

test("an existing organization does not admit a stranger without administrator bindings", async () => {
  await seedProject(env.DB);
  expect((await login({}, memberId, "uninvited")).status).toBe(403);
  expect(await admissionRows()).toEqual({ users: 0, organizations: 1, memberships: 0, sessions: 0 });
});

test("an account the administrator enrolls by GitHub ID can sign in as a member", async () => {
  const bindings = { ADMIN_GITHUB_IDS: String(ownerId) };
  const owner = await login(bindings, ownerId, "owner");
  const admin = await viewerFromRequest({ ...env, ...bindings }, sessionRequest(owner));
  expect(admin?.role).toBe("admin");
  // The installation administrator enrolls the member through D1, as described in the README.
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO users (id, github_id, login, created_at)
      VALUES ('usr_member', ?1, 'pending-member', '2026-01-01')`).bind(memberId),
    env.DB.prepare(`INSERT INTO memberships (org_id, user_id, role, created_at)
      VALUES (?1, 'usr_member', 'viewer', '2026-01-01')`).bind(admin!.orgId),
  ]);
  const response = await login({}, memberId, "member-after-enrollment");
  expect(response.status).toBe(302);
  const request = sessionRequest(response);
  expect(await viewerFromRequest(env, request)).toMatchObject({
    orgId: admin!.orgId, role: "viewer", login: "member-after-enrollment", name: "Test profile",
  });
  await env.DB.prepare(`DELETE FROM memberships WHERE user_id = 'usr_member'`).run();
  expect(await viewerFromRequest({ ...env, ...bindings }, request)).toBeUndefined();
});

test("a recycled login in a legacy binding cannot provision an administrator", async () => {
  const legacy = { ADMIN_GITHUB_LOGINS: formerLogin };
  expect((await login(legacy, memberId, formerLogin)).status).toBe(403);
  expect(await admissionRows()).toEqual({ users: 0, organizations: 0, memberships: 0, sessions: 0 });
});

test.each(["", "abc", " , ", "-1", "8.79000001e8"])("malformed administrator IDs %j fail closed and log an error", async (ids) => {
  const error = spyOn(console, "error").mockImplementation(() => undefined);
  try {
    expect((await login({ ADMIN_GITHUB_IDS: ids }, ownerId, "owner")).status).toBe(403);
    expect(error.mock.calls).toEqual([["nitro-cloud: ADMIN_GITHUB_IDS is set but contains no numeric GitHub user IDs."]]);
    expect(await admissionRows()).toEqual({ users: 0, organizations: 0, memberships: 0, sessions: 0 });
  } finally {
    error.mockRestore();
  }
});

test("administrator sign-in and existing sessions require the current GitHub ID allowlist", async () => {
  const bindings = { ADMIN_GITHUB_IDS: String(ownerId) };
  const response = await login(bindings, ownerId, formerLogin);
  expect(response.status).toBe(302);
  const request = sessionRequest(response);
  expect(await viewerFromRequest({ ...env, ...bindings }, request)).toMatchObject({ role: "admin" });

  const legacy = { ADMIN_GITHUB_LOGINS: formerLogin };
  for (const changed of [{ ...legacy }, { ...legacy, ADMIN_GITHUB_IDS: String(memberId) }]) {
    expect(await viewerFromRequest({ ...env, ...changed }, request)).toBeUndefined();
    expect((await login(changed, ownerId, formerLogin)).status).toBe(403);
  }
  expect(await admissionRows()).toEqual({ users: 1, organizations: 1, memberships: 1, sessions: 1 });
});

test("HTTPS logout expires the host-only cookie and deletes the session", async () => {
  const bindings = { ADMIN_GITHUB_IDS: String(ownerId) };
  const response = await login(bindings, ownerId, "owner");
  const request = sessionRequest(response);
  const legacy = new Request(request.url, { headers: { cookie: request.headers.get("cookie")!.replace("__Host-", "") } });
  expect(await viewerFromRequest({ ...env, ...bindings }, legacy)).toBeUndefined();
  const logout = await handleApi(new Request(`${origin}/auth/logout`, { method: "POST", headers: request.headers }), env);
  expect(logout.status).toBe(302);
  expect(logout.headers.getSetCookie()).toEqual(["__Host-nc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure"]);
  expect(await admissionRows()).toMatchObject({ sessions: 0 });
});

test("DEV_LOGIN fails closed on public hosts and developer sessions only work on enabled loopback", async () => {
  const dev = { ...env, DEV_LOGIN: "1" };
  expect((await handleApi(new Request(`${local}/auth/dev-login`), env)).status).toBe(404);
  const production = new Request(`${origin}/auth/dev-login`, { headers: { "x-forwarded-host": "localhost" } });
  expect((await handleApi(production, dev)).status).toBe(404);
  expect(await admissionRows()).toEqual({ users: 0, organizations: 0, memberships: 0, sessions: 0 });

  const response = await handleApi(new Request(`${local}/auth/dev-login`), dev);
  expect(response.status).toBe(302);
  expect(response.headers.getSetCookie()).toEqual([
    expect.stringMatching(/^nc_session=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1209600$/),
  ]);
  expect(await viewerFromRequest(dev, sessionRequest(response, local))).toMatchObject({ role: "admin" });
  expect(await viewerFromRequest(env, sessionRequest(response, local))).toBeUndefined();
  const secureLocal = await handleApi(new Request("https://localhost/auth/dev-login"), dev);
  expect(await viewerFromRequest(dev, sessionRequest(secureLocal, "https://localhost"))).toMatchObject({ role: "admin" });
  expect(await viewerFromRequest(dev, sessionRequest(secureLocal))).toBeUndefined();
});

test.each([
  [null, "/"],
  ["/projects?sort=name#overview", "/projects?sort=name#overview"],
  ["https://other.example.test", "/"],
  ["//other.example.test", "/"],
  ["/\\other.example.test", "/"],
  ["/\t/other.example.test", "/"],
])("dev login handles returnTo %j", async (returnTo, location) => {
  const url = new URL("/auth/dev-login", local);
  if (returnTo !== null) url.searchParams.set("returnTo", returnTo);
  const response = await handleApi(new Request(url), { ...env, DEV_LOGIN: "1" });
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe(location);
});

test("artifact downloads through a dashboard session require membership in the project's organization", async () => {
  const project = await seedProject(env.DB);
  const bindings = { ADMIN_GITHUB_IDS: String(ownerId) };
  const response = await login(bindings, ownerId, "owner");
  const configured = { ...env, ...bindings };
  const viewer = await viewerFromRequest(configured, sessionRequest(response));
  expect(viewer?.orgId).toBe(project.orgId);
  const other = await seedProject(env.DB, "0000000002");
  const artifactId = "art_00000000000000000000";
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO apps (id, project_id, platform, bundle_id, ingest_key, created_at)
      VALUES ('app_fixture', ?1, 'ios', 'com.example.fixture', 'fixture-key', '2026-01-01')`).bind(project.projectId),
    env.DB.prepare(`INSERT INTO builds (id, app_id, profile, distribution, status, started_at, updated_at)
      VALUES ('build-fixture', 'app_fixture', 'production', 'store', 'succeeded', '2026-01-01', '2026-01-01')`),
    env.DB.prepare(`INSERT INTO artifacts (id, build_id, kind, file_name, size, sha256, r2_key, status, created_at, expires_at)
      VALUES (?1, 'build-fixture', 'ipa', 'test.ipa', 7, ?2, 'test.ipa', 'complete', '2026-01-01', ?3)`)
      .bind(artifactId, "f".repeat(64), new Date(Date.now() + 60_000).toISOString()),
  ]);
  await env.ARTIFACTS.put("test.ipa", "fixture");
  const request = sessionRequest(response, `${origin}/artifacts/${artifactId}/download`);
  const worker = (await cloud.mf.getWorker()) as unknown as { fetch: typeof fetch };
  const download = () => worker.fetch(request.url, { headers: request.headers });
  const allowed = await download();
  expect(allowed.status).toBe(200);
  expect(await allowed.text()).toBe("fixture");
  await env.DB.prepare(`UPDATE apps SET project_id = ?1 WHERE id = 'app_fixture'`).bind(other.projectId).run();
  expect((await download()).status).toBe(404);
  await env.DB.prepare(`DELETE FROM memberships WHERE user_id = ?1`).bind(viewer!.userId).run();
  expect((await download()).status).toBe(403);
});
