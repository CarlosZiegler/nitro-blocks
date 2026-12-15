import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { prefixed, sha256Hex } from "nitro-blocks-cloud-contract";
import { createApiToken } from "../src/api/auth.ts";
import { seedProject, setupTimeout, startCloud, type TestCloud } from "./support.ts";

let cloud: TestCloud;
let ownerToken: string;
let ownerTokenId: string;
let ownerId: string;
let orgId: string;
let external: Awaited<ReturnType<typeof seedProject>>;
let projectId: string;
let readToken: string;
let projectAdminToken: string;

beforeAll(async () => {
  cloud = await startCloud({ bindings: { DEV_LOGIN: "1", ARTIFACT_RETENTION_DAYS: "12" } });
  const login = await cloud.fetch("/auth/dev-login", { redirect: "manual" });
  expect(login.status).toBe(302);
  const owner = await cloud.db
    .prepare("SELECT org_id, user_id FROM memberships")
    .first<{ org_id: string; user_id: string }>();
  ({ org_id: orgId, user_id: ownerId } = owner!);
  ({ id: ownerTokenId, token: ownerToken } = await createApiToken(cloud.db, {
    projectId: null,
    accountOrgId: orgId,
    createdBy: ownerId,
    name: "Automation",
    scopes: ["admin", "read"],
  }));
  external = await seedProject(cloud.db);
  const response = await api(ownerToken, "POST", "/projects", { name: "Managed app" });
  expect(response.status).toBe(201);
  projectId = ((await response.json()) as { id: string }).id;
  readToken = await issue(["read"]);
  projectAdminToken = await issue(["admin"]);
}, setupTimeout);

afterAll(() => cloud?.dispose());

function api(token: string, method: string, path: string, body?: unknown) {
  return cloud.fetch(`/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function issue(scopes: string[]) {
  const response = await api(ownerToken, "POST", "/tokens", {
    projectId,
    name: "Automation",
    scopes,
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { token: string }).token;
}

async function mcp(token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/mcp", await cloud.mf.ready), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

test("account, project admin, read and reporter tokens have separate access", async () => {
  expect(await (await api(ownerToken, "GET", "/projects")).json()).toEqual([
    expect.objectContaining({ id: projectId }),
  ]);
  expect(await (await api(readToken, "GET", "/projects")).json()).toEqual([
    expect.objectContaining({ id: projectId }),
  ]);
  expect((await api(readToken, "POST", "/projects", { name: "Forbidden" })).status).toBe(403);
  expect((await api(projectAdminToken, "POST", "/projects", { name: "Forbidden" })).status).toBe(
    403,
  );
  expect((await api(external.token, "GET", `/projects/${projectId}/apps`)).status).toBe(404);
  expect((await api(ownerToken, "GET", `/projects/${external.projectId}/apps`)).status).toBe(404);
  const reporter = await createApiToken(cloud.db, {
    projectId,
    name: "reporter",
    scopes: ["builds:write"],
  });
  expect((await api(reporter.token, "GET", "/projects")).status).toBe(403);
  expect(
    (
      await api(ownerToken, "POST", "/tokens", {
        projectId,
        name: "Forbidden",
        scopes: ["builds:write"],
      })
    ).status,
  ).toBe(403);
  expect(
    (await api(projectAdminToken, "POST", "/tokens", { name: "Forbidden", scopes: ["admin"] }))
      .status,
  ).toBe(403);
  expect(
    (
      await api(projectAdminToken, "POST", "/tokens", {
        projectId,
        name: "Forbidden",
        scopes: ["read"],
      })
    ).status,
  ).toBe(403);
  expect(
    (await api(ownerToken, "POST", "/tokens", { name: "Forbidden", scopes: ["read"] })).status,
  ).toBe(400);
  const accountChild = await api(ownerToken, "POST", "/tokens", {
    name: "Rotate account",
    scopes: ["admin"],
  });
  expect(accountChild.status).toBe(201);
  const { id, token } = (await accountChild.json()) as { id: string; token: string };
  expect((await api(token, "GET", "/projects")).status).toBe(200);
  expect((await api(ownerToken, "DELETE", `/tokens/${id}`)).status).toBe(200);
  expect((await api(token, "GET", "/projects")).status).toBe(401);
});

test("app registration, settings and revocation commit audit rows without credentials", async () => {
  const rename = await api(projectAdminToken, "PATCH", `/projects/${projectId}`, {
    name: "Renamed",
  });
  expect(rename.status).toBe(200);
  const appsPath = `/projects/${projectId}/apps`;
  const args = { bundleId: "test.example.agent", platform: "ios" };
  const created = await api(projectAdminToken, "POST", appsPath, args);
  expect(created.status).toBe(201);
  const app = (await created.json()) as { id: string; ingest_key: string };
  const retry = await api(projectAdminToken, "POST", appsPath, args);
  expect(await retry.json()).toEqual(app);
  expect(await (await api(readToken, "GET", `${appsPath}/${app.id}/ingest-key`)).json()).toEqual({
    ingestKey: app.ingest_key,
  });
  expect(
    (
      await api(readToken, "PUT", `${appsPath}/${app.id}/ota`, {
        server: "https://ota.example.test",
        channels: ["production"],
      })
    ).status,
  ).toBe(403);
  const ota = { server: "https://ota.example.test", channels: ["production", "staging"] };
  expect(
    await (await api(projectAdminToken, "PUT", `${appsPath}/${app.id}/ota`, ota)).json(),
  ).toEqual(ota);
  expect(await (await api(readToken, "GET", `${appsPath}/${app.id}/ota`)).json()).toEqual(ota);
  expect(
    (
      await api(projectAdminToken, "PUT", `${appsPath}/${app.id}/ota`, {
        ...ota,
        server: "https://:password@ota.example.test",
      })
    ).status,
  ).toBe(400);
  const createdToken = await api(ownerToken, "POST", "/tokens", {
    projectId,
    name: "Rotate",
    scopes: ["read"],
  });
  const { id, token } = (await createdToken.json()) as { id: string; token: string };
  expect(
    (await api(ownerToken, "DELETE", `/tokens/${id}?projectId=${external.projectId}`)).status,
  ).toBe(404);
  expect((await api(ownerToken, "DELETE", `/tokens/${id}?projectId=${projectId}`)).status).toBe(
    200,
  );
  expect((await api(ownerToken, "DELETE", `/tokens/${id}?projectId=${projectId}`)).status).toBe(
    200,
  );
  expect((await api(token, "GET", "/projects")).status).toBe(401);

  const metadata = JSON.stringify(
    await (await api(ownerToken, "GET", `/tokens?projectId=${projectId}`)).json(),
  );
  expect(metadata).not.toContain(token);
  expect(metadata).not.toContain(await sha256Hex(token));

  const { results } = await cloud.db
    .prepare("SELECT * FROM audit_log WHERE project_id = ?1 ORDER BY id")
    .bind(projectId)
    .all();
  expect(results).toContainEqual(
    expect.objectContaining({
      action: "projects.create",
      actor_token_id: ownerTokenId,
      actor_user_id: ownerId,
      target_id: projectId,
      created_at: expect.any(String),
    }),
  );
  expect(results.filter((row) => row.target_id === app.id).map((row) => row.action)).toEqual([
    "apps.register",
    "ota.set",
  ]);
  expect(results.filter((row) => row.target_id === id).map((row) => row.action)).toEqual([
    "tokens.create",
    "tokens.revoke",
  ]);
  expect(JSON.stringify(results)).not.toContain(ownerToken);
});

test("REST reads project diagnostics and the installation retention policy", async () => {
  for (const resource of ["builds", "submissions", "updates", "health", "crashes"]) {
    expect((await api(readToken, "GET", `/projects/${projectId}/${resource}`)).status).toBe(200);
  }
  expect(
    await (await api(readToken, "GET", `/projects/${projectId}/privacy`)).json(),
  ).toMatchObject({
    detailDays: 14,
    aggregateDays: 90,
    artifactDays: 12,
    sourceMapDays: 365,
    consent: "device-config",
  });
});

test("MCP filters tools per principal, enforces scope on calls and issues digest-only tokens", async () => {
  const reader = await mcp(readToken);
  const account = await mcp(ownerToken);
  const projectAdmin = await mcp(projectAdminToken);
  try {
    const readTools = (await reader.listTools()).tools;
    expect(readTools.map((tool) => tool.name)).toContain("crash_get");
    expect(readTools.map((tool) => tool.name)).not.toContain("tokens_create");
    expect((await projectAdmin.listTools()).tools.map((tool) => tool.name)).not.toContain(
      "projects_create",
    );
    const listed = await reader.callTool({ name: "projects_list", arguments: {} });
    expect(JSON.stringify(listed)).toContain(projectId);
    expect(
      (await reader.callTool({ name: "projects_create", arguments: { name: "Forbidden" } }))
        .isError,
    ).toBe(true);
    const leakedInput = await account.callTool({
      name: "projects_list",
      arguments: { [ownerToken]: true },
    });
    expect(leakedInput.isError).toBe(true);
    expect(JSON.stringify(leakedInput)).not.toContain(ownerToken);
    const tools = (await account.listTools()).tools;
    expect(tools.find((tool) => tool.name === "tokens_create")?.inputSchema.required).toContain(
      "tokenHash",
    );
    const token = prefixed("nct_", 40);
    const tokenHash = await sha256Hex(token);
    const input = { projectId, name: "Credential provisioned offline", scopes: ["read"] };
    expect((await account.callTool({ name: "tokens_create", arguments: input })).isError).toBe(
      true,
    );
    const minted = await account.callTool({
      name: "tokens_create",
      arguments: { ...input, tokenHash },
    });
    expect(minted.isError).toBeUndefined();
    expect(JSON.stringify(minted)).toContain("tok_");
    expect(JSON.stringify(minted)).not.toContain(token);
    expect(JSON.stringify(minted)).not.toContain(tokenHash);
    expect((await api(token, "GET", "/projects")).status).toBe(200);
  } finally {
    await Promise.all([reader.close(), account.close(), projectAdmin.close()]);
  }
});

test("authentication failures are rate-limited per client across REST and MCP", async () => {
  const headers = { "cf-connecting-ip": "203.0.113.12" };
  for (let count = 0; count < 20; count++) {
    expect((await cloud.fetch("/api/v1/projects", { headers })).status).toBe(401);
  }
  expect((await cloud.fetch("/mcp", { method: "POST", headers })).status).toBe(429);
  await cloud.db.prepare("DELETE FROM token_auth_failures").run();
});

test("removing the account administrator invalidates their account tokens", async () => {
  await cloud.db
    .prepare("UPDATE memberships SET role = 'viewer' WHERE user_id = ?1 AND org_id = ?2")
    .bind(ownerId, orgId)
    .run();
  expect((await api(ownerToken, "GET", "/projects")).status).toBe(401);
  expect((await api(readToken, "GET", "/projects")).status).toBe(200);
});
