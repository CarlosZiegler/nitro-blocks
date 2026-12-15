import { auditWrite, type AuditActor } from "../data/audit.ts";
import { idPrefix, prefixed, randomBytes, sha256Hex, toHex, tokenPattern, tokenScopes, type Scope } from "nitro-blocks-cloud-contract";
import { accessDenied } from "./access-denied.ts";
import { errorResponse, HttpError, isLoopback, nowIso, type Env } from "./http.ts";

const secureSessionCookie = "__Host-nc_session";
const localSessionCookie = "nc_session";
const sessionDays = 14;
const oauthCookie = "__Host-nc_oauth";
const oauthLifetime = 10 * 60;
const installationOrg = "SELECT id FROM organizations ORDER BY created_at, id LIMIT 1";

function oauthCookieHeader(value: string, maxAge: number): string {
  return `${oauthCookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export { tokenScopes as allScopes, type Scope };

export function parseScopes(value: string): Scope[] {
  return tokenScopes.filter((scope) => value.split(" ").includes(scope));
}

export interface TokenPrincipal extends AuditActor {
  tokenId: string;
  projectId: string | null;
  scopes: Scope[];
}

export type Role = "viewer" | "publisher" | "admin";

export interface Viewer {
  userId: string;
  login: string;
  name: string | null;
  avatarUrl: string | null;
  orgId: string;
  role: Role;
}

type TokenGrant = { projectId: string; createdBy?: string } |
  { projectId: null; accountOrgId: string; createdBy: string };

export async function createApiToken<T extends TokenGrant>(
  db: D1Database,
  input: T & { name: string; scopes: Scope[]; tokenHash?: string; actor?: AuditActor },
): Promise<{ id: string; token: string }> {
  const token = input.tokenHash ? "" : prefixed(idPrefix.token, 40);
  const id = prefixed("tok_", 16);
  const insert = db.prepare(
    `INSERT INTO api_tokens (id, project_id, account_org_id, name, token_hash, prefix, scopes, created_by, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT (token_hash) DO NOTHING`,
  ).bind(
    id, input.projectId, "accountOrgId" in input ? input.accountOrgId : null, input.name,
    input.tokenHash ?? await sha256Hex(token), token.slice(0, 10) || idPrefix.token,
    input.scopes.join(" "), input.createdBy ?? null, nowIso(),
  );
  const result = input.actor
    ? (await db.batch([insert, auditWrite(db, input.actor, input.projectId, "tokens.create", id)]))[0]!
    : await insert.run();
  if (!result.meta.changes) throw new HttpError(409, "That token digest is already registered.");
  return { id, token };
}

const authFailureLimit = 20;

type TokenEnv = Pick<Env, "DB" | "ADMIN_GITHUB_IDS" | "DEV_LOGIN">;

export async function tokenFromRequest(env: TokenEnv, request: Request): Promise<TokenPrincipal> {
  const db = env.DB;
  const minute = Math.floor(Date.now() / 60_000);
  const client = await sha256Hex(request.headers.get("cf-connecting-ip") ?? "unknown");
  const limited = await db.prepare(
    `SELECT 1 FROM token_auth_failures WHERE client_hash = ?1 AND minute = ?2 AND failures >= ?3`,
  ).bind(client, minute, authFailureLimit).first();
  if (limited) throw new HttpError(429, "Too many failed token checks. Try again in a minute.");

  const fail = async (): Promise<never> => {
    await db.prepare(
      `INSERT INTO token_auth_failures (client_hash, minute, failures) VALUES (?1, ?2, 1)
       ON CONFLICT (client_hash) DO UPDATE SET minute = excluded.minute,
         failures = CASE WHEN minute = excluded.minute THEN min(failures + 1, ?3) ELSE 1 END
       WHERE minute <= excluded.minute`,
    ).bind(client, minute, authFailureLimit).run();
    throw new HttpError(401, "Send a valid Nitro Cloud Bearer token.");
  };
  const secret = request.headers.get("authorization")?.slice(7) ?? "";
  if (!request.headers.get("authorization")?.startsWith("Bearer ") || !tokenPattern.test(secret)) return fail();
  const row = await db.prepare(
    `SELECT t.id, t.project_id, t.account_org_id, t.scopes, t.created_by,
       coalesce(p.org_id, t.account_org_id) AS org_id, u.github_id, m.role
     FROM api_tokens t
     LEFT JOIN projects p ON p.id = t.project_id
     LEFT JOIN users u ON u.id = t.created_by
     LEFT JOIN memberships m ON m.user_id = u.id AND m.org_id = t.account_org_id
     WHERE t.token_hash = ?1 AND t.revoked_at IS NULL`,
  ).bind(await sha256Hex(secret)).first<{
    id: string; project_id: string | null; account_org_id: string | null; scopes: string;
    created_by: string | null; org_id: string; github_id: number | null; role: Role | null;
  }>();
  if (!row) return fail();
  const scopes = parseScopes(row.scopes);
  if (row.account_org_id && (
    !scopes.includes("admin") || row.role !== "admin" ||
    !(row.github_id === null ? devLoginEnabled(env, request) : isGithubAdmin(env, row.github_id))
  )) return fail();
  // Bookkeeping is best effort. It is not a user mutation.
  await db.prepare(`UPDATE api_tokens SET last_used_at = ?2 WHERE id = ?1`)
    .bind(row.id, nowIso()).run().catch(() => undefined);
  return { tokenId: row.id, projectId: row.project_id, orgId: row.org_id, userId: row.created_by ?? undefined, scopes };
}

export function hasScope(principal: TokenPrincipal, scope: Scope | readonly Scope[]): boolean {
  return typeof scope === "string" ? principal.scopes.includes(scope) : scope.some((entry) => principal.scopes.includes(entry));
}

export function requireScope(principal: TokenPrincipal, scope: Scope | readonly Scope[]): void {
  if (!hasScope(principal, scope)) throw new HttpError(403, "The token lacks the scope required for this action.");
}

/** Legacy producers always authenticate with a project token. */
export async function authenticateToken(env: TokenEnv, request: Request, scope: Scope | readonly Scope[]) {
  const principal = await tokenFromRequest(env, request);
  requireScope(principal, scope);
  if (!principal.projectId) throw new HttpError(403, "Reporting requires a project token.");
  return { ...principal, projectId: principal.projectId };
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

function sessionCookieName(request: Request): string {
  const url = new URL(request.url);
  return url.protocol === "http:" && isLoopback(url) ? localSessionCookie : secureSessionCookie;
}

function sessionCookieHeader(request: Request, value: string, maxAge: number): string {
  const name = sessionCookieName(request);
  const secure = name === secureSessionCookie ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function devLoginEnabled(env: Pick<Env, "DEV_LOGIN">, request: Request): boolean {
  return env.DEV_LOGIN === "1" && isLoopback(new URL(request.url));
}

function isGithubAdmin(env: Pick<Env, "ADMIN_GITHUB_IDS">, githubId: number): boolean {
  const configured = env.ADMIN_GITHUB_IDS;
  if (configured === undefined) return false;
  const ids = typeof configured === "string"
    ? configured.split(",").map((id) => id.trim()).filter((id) => /^\d+$/.test(id))
    : [];
  if (ids.length === 0) {
    console.error("nitro-cloud: ADMIN_GITHUB_IDS is set but contains no numeric GitHub user IDs.");
  }
  return ids.includes(String(githubId));
}

export async function viewerFromRequest(env: Env, request: Request): Promise<Viewer | undefined> {
  const token = readCookie(request, sessionCookieName(request));
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return undefined;
  const row = await env.DB
    .prepare(
      `SELECT u.id AS user_id, u.github_id, u.login, u.name, u.avatar_url, m.org_id, m.role
       FROM web_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN memberships m ON m.user_id = u.id
       WHERE s.token_hash = ?1 AND s.expires_at > ?2 AND m.org_id = (${installationOrg})`,
    )
    .bind(await sha256Hex(token), nowIso())
    .first<{ user_id: string; github_id: number | null; login: string; name: string | null; avatar_url: string | null; org_id: string; role: Role }>();
  if (!row) return undefined;
  if (row.github_id === null) {
    if (!devLoginEnabled(env, request)) return undefined;
  } else if (row.role === "admin" && !isGithubAdmin(env, row.github_id)) {
    return undefined;
  }
  return {
    userId: row.user_id,
    login: row.login,
    name: row.name,
    avatarUrl: row.avatar_url,
    orgId: row.org_id,
    role: row.role,
  };
}

async function startSession(db: D1Database, request: Request, orgId: string, userId: string, returnTo = "/"): Promise<Response> {
  const token = toHex(randomBytes(32));
  const expires = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000).toISOString();
  const result = await db
    .prepare(
      `INSERT INTO web_sessions (token_hash, user_id, created_at, expires_at)
       SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM memberships WHERE org_id = ?5 AND user_id = ?2)`,
    )
    .bind(await sha256Hex(token), userId, nowIso(), expires, orgId)
    .run();
  if (result.meta.changes === 0) return accessDenied();
  return new Response(null, {
    status: 302,
    headers: {
      location: returnTo,
      "set-cookie": sessionCookieHeader(request, token, sessionDays * 24 * 60 * 60),
      "cache-control": "no-store",
    },
  });
}

export async function signOut(db: D1Database, request: Request): Promise<Response> {
  const token = readCookie(request, sessionCookieName(request));
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    await db.prepare(`DELETE FROM web_sessions WHERE token_hash = ?1`).bind(await sha256Hex(token)).run();
  }
  return new Response(null, {
    status: 302,
    headers: { location: "/login", "set-cookie": sessionCookieHeader(request, "", 0), "cache-control": "no-store" },
  });
}

type GitHubProfile = { githubId: number; login: string; name: string | null; avatarUrl: string | null };

async function provisionAdmin(
  db: D1Database,
  user: Omit<GitHubProfile, "githubId"> & { githubId: number | null },
): Promise<{ org_id: string; user_id: string }> {
  const now = nowIso();
  // GitHub users are identified by ID. The local developer has no GitHub ID.
  const identity = "github_id IS ?2 AND (?2 IS NOT NULL OR login = ?3)";
  const [, , grant] = await db.batch<{ org_id: string; user_id: string }>([
    db.prepare(
      `INSERT INTO organizations (id, name, created_at)
       SELECT ?1, 'Nitro Cloud', ?2 WHERE NOT EXISTS (SELECT 1 FROM organizations)`,
    ).bind(prefixed(idPrefix.organization, 16), now),
    db.prepare(
      `INSERT INTO users (id, github_id, login, name, avatar_url, created_at, last_login_at)
       VALUES (coalesce((SELECT id FROM users WHERE ${identity}), ?1),
         ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT (id) DO UPDATE SET login = ?3, name = ?4, avatar_url = ?5, last_login_at = ?6`,
    ).bind(prefixed(idPrefix.user, 16), user.githubId, user.login, user.name, user.avatarUrl, now),
    db.prepare(
      `INSERT INTO memberships (org_id, user_id, role, created_at)
       SELECT (${installationOrg}), (SELECT id FROM users WHERE ${identity}), 'admin', ?1
       ON CONFLICT (org_id, user_id) DO UPDATE SET role = 'admin'
       RETURNING org_id, user_id`,
    ).bind(now, user.githubId, user.login),
  ]);
  const membership = grant?.results[0];
  if (!membership) throw new Error("Administrator provisioning did not return a membership.");
  return membership;
}

/** Local development login. Only on loopback hosts and only when DEV_LOGIN=1. */
export async function devLogin(env: Env, request: Request): Promise<Response> {
  if (!devLoginEnabled(env, request)) throw new HttpError(404, "Not found.");
  const url = new URL(request.url);
  const admin = await provisionAdmin(env.DB, { githubId: null, login: "local-dev", name: "Local developer", avatarUrl: null });
  return startSession(env.DB, request, admin.org_id, admin.user_id, safeReturn(url.searchParams.get("returnTo")));
}

function safeReturn(value: string | null): string {
  if (!value?.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  return value;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** Starts GitHub OAuth with `state` and PKCE (S256). */
export async function githubLogin(env: Env, request: Request): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    throw new HttpError(503, "GitHub sign-in is not configured on this installation.");
  }
  const state = base64Url(randomBytes(24));
  const browser = base64Url(randomBytes(32));
  const verifier = base64Url(randomBytes(48));
  const challenge = base64Url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM oauth_states WHERE expires_at < ?1`).bind(nowIso()),
    env.DB
      .prepare(`INSERT INTO oauth_states (state_hash, code_verifier, expires_at, browser_hash) VALUES (?1, ?2, ?3, ?4)`)
      .bind(await sha256Hex(state), verifier, nowIso(Date.now() + oauthLifetime * 1000), await sha256Hex(browser)),
  ]);
  const callback = new URL("/auth/github/callback", request.url);
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", callback.toString());
  authorize.searchParams.set("scope", "read:user");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  authorize.searchParams.set("allow_signup", "false");
  return new Response(null, {
    status: 302,
    headers: {
      location: authorize.toString(),
      "cache-control": "no-store",
      "set-cookie": oauthCookieHeader(browser, oauthLifetime),
    },
  });
}

export async function githubCallback(
  env: Env,
  request: Request,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    throw new HttpError(400, "The GitHub callback is incomplete.");
  }
  const browser = readCookie(request, oauthCookie);
  if (!/^[A-Za-z0-9_-]{32}$/.test(state) || !browser || !/^[A-Za-z0-9_-]{43}$/.test(browser)) {
    throw new HttpError(400, "The sign-in link expired. Start again.");
  }
  const stateHash = await sha256Hex(state);
  const stored = await env.DB
    .prepare(`DELETE FROM oauth_states WHERE state_hash = ?1 AND expires_at > ?2 AND browser_hash = ?3 RETURNING code_verifier`)
    .bind(stateHash, nowIso(), await sha256Hex(browser))
    .first<{ code_verifier: string }>();
  if (!stored) throw new HttpError(400, "The sign-in link expired. Start again.");
  const response = await completeGithubLogin(env, request, code, stored.code_verifier, fetchImpl).catch(errorResponse);
  response.headers.append("set-cookie", oauthCookieHeader("", 0));
  return response;
}

async function completeGithubLogin(
  env: Env, request: Request, code: string, verifier: string, fetchImpl: typeof fetch,
): Promise<Response> {
  const tokenResponse = await fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: new URL("/auth/github/callback", request.url).toString(),
      code_verifier: verifier,
    }),
  });
  const tokenBody = (await tokenResponse.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenResponse.ok || !tokenBody.access_token) throw new HttpError(502, "GitHub did not issue a token.");
  const userResponse = await fetchImpl("https://api.github.com/user", {
    headers: { authorization: `Bearer ${tokenBody.access_token}`, "user-agent": "nitro-cloud", accept: "application/json" },
  });
  const profile = (await userResponse.json().catch(() => ({}))) as {
    id?: number;
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
  };
  if (!userResponse.ok || typeof profile.id !== "number" || !Number.isSafeInteger(profile.id) || profile.id <= 0 ||
      typeof profile.login !== "string" || !profile.login) {
    throw new HttpError(502, "GitHub did not return the user.");
  }
  const user: GitHubProfile = {
    githubId: profile.id,
    login: profile.login,
    name: profile.name ?? null,
    avatarUrl: profile.avatar_url ?? null,
  };
  if (isGithubAdmin(env, user.githubId)) {
    const admin = await provisionAdmin(env.DB, user);
    return startSession(env.DB, request, admin.org_id, admin.user_id);
  }

  // The membership predicate and profile update run together. Legacy admin rows require the
  // current administrator configuration, even when they were granted by an older deployment.
  const orgId = await env.DB.prepare(installationOrg).first<string>("id");
  if (!orgId) return accessDenied();
  const userId = await env.DB
    .prepare(
      `UPDATE users SET login = ?2, name = ?3, avatar_url = ?4, last_login_at = ?5
       WHERE github_id = ?1 AND EXISTS (
         SELECT 1 FROM memberships WHERE org_id = ?6 AND user_id = users.id AND role IN ('viewer', 'publisher')
       )
       RETURNING id`,
    )
    .bind(user.githubId, user.login, user.name, user.avatarUrl, nowIso(), orgId)
    .first<string>("id");
  if (!userId) return accessDenied();
  return startSession(env.DB, request, orgId, userId);
}
