import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { createApiToken } from "../src/api/auth.ts";

const root = join(import.meta.dir, "..");

/**
 * Budget for a hook that boots workerd and seeds it. Bun's 5 s default is shorter than a cold boot on a
 * busy machine that type-checks other packages in parallel; when it fires, afterAll disposes the Cloud
 * under the still-running hook and its next request fails with ECONNREFUSED.
 */
export const setupTimeout = 30_000;
let bundled: Promise<string> | undefined;

/** Bundles the API-only Worker entry once per test run. */
function workerScript(): Promise<string> {
  bundled ??= build({
    entryPoints: [join(root, "src/api/worker.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2024",
    write: false,
    logLevel: "silent",
    mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "import"],
  }).then((result) => result.outputFiles[0]!.text);
  return bundled;
}

/** Splits a migration into statements, keeping CREATE TRIGGER … END; blocks whole. */
export function splitSql(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inTrigger = false;
  for (const raw of sql.split("\n")) {
    const line = raw.replace(/--.*$/, "");
    if (!line.trim()) continue;
    current += `${line}\n`;
    if (/^\s*CREATE TRIGGER/i.test(line)) inTrigger = true;
    if (inTrigger ? /^\s*END;\s*$/i.test(line) : /;\s*$/.test(line)) {
      statements.push(current.trim());
      current = "";
      inTrigger = false;
    }
  }
  return statements;
}

export interface TestCloud {
  mf: Miniflare;
  db: D1Database;
  bucket: R2Bucket;
  fetch(path: string, init?: RequestInit): Promise<Response>;
  dispose(): Promise<void>;
}

export async function startCloud(
  options: { bindings?: Record<string, string>; outbound?: (request: Request) => Promise<Response> | Response } = {},
): Promise<TestCloud> {
  // Miniflare 5 takes a new option shape; the converter accepts the documented v4 shape.
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      unsafeTriggerHandlers: true,
      workers: [
        {
          name: "nitro-cloud",
          modules: true,
        script: await workerScript(),
        compatibilityDate: "2026-11-23",
        compatibilityFlags: ["nodejs_compat"],
        d1Databases: ["DB"],
        r2Buckets: ["ARTIFACTS"],
        bindings: { INSTALL_HASH_SALT: "test-salt-0123456789abcdef", ...options.bindings },
          ...(options.outbound && { outboundService: options.outbound as never }),
        },
      ],
    } as never),
  );
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  const bucket = (await mf.getR2Bucket("ARTIFACTS")) as unknown as R2Bucket;
  const migrations = join(root, "migrations");
  const statements: string[] = [];
  for (const file of (await readdir(migrations)).sort()) {
    statements.push(...splitSql(await readFile(join(migrations, file), "utf8")));
  }
  // One round trip for the whole schema: on a busy machine each statement costs a workerd hop.
  await db.batch(statements.map((statement) => db.prepare(statement)));
  const origin = await mf.ready;
  return {
    mf,
    db,
    bucket,
    fetch: (path, init) => fetch(new URL(path, origin), init),
    dispose: () => mf.dispose(),
  };
}

export async function seedProject(db: D1Database, suffix = "0000000001") {
  const orgId = `org_${suffix}`;
  const projectId = `prj_${suffix}`;
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO organizations (id, name, created_at) VALUES (?1, 'Test', ?2)`).bind(orgId, now).run();
  await db
    .prepare(`INSERT INTO projects (id, org_id, slug, name, created_at) VALUES (?1, ?2, ?3, 'Example', ?4)`)
    .bind(projectId, orgId, `example-${suffix}`, now)
    .run();
  const { token } = await createApiToken(db, {
    projectId,
    name: "ship",
    scopes: ["builds:write", "updates:write", "read"],
  });
  return { orgId, projectId, token };
}
