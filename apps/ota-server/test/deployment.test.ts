import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createMemoryBucket, type Env } from "nitro-ota-server";
import worker from "../src/index.ts";

const testKeyId = "test-2026-12";
const testPublicKey = "Fh0d3bFNMLkWBnwoWmc-w9sSCU6A-EBKy2DNMI7cK5k";

interface WranglerEnvironment {
  routes?: { pattern: string; custom_domain?: boolean }[];
  r2_buckets?: { binding: string; bucket_name: string }[];
  vars?: Record<string, unknown>;
  workers_dev?: boolean;
}

type WranglerConfig = WranglerEnvironment & { env?: unknown; account_id?: unknown };

function readJsonc<T>(path: string): T {
  const text = readFileSync(new URL(path, import.meta.url), "utf8");
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, "")) as T;
}

const wrangler = readJsonc<WranglerConfig>("../wrangler.jsonc");
const appConfig = readJsonc<{ channel: string; baseURL?: string; publicKeys: Record<string, string> }>(
  "../../example/ota/config.json",
);
const shipConfig = readJsonc<{ ota?: { server?: string; keyId?: string } }>("../../example/nitro-ship.json");

function pinnedKeys(environment: WranglerEnvironment | undefined): Record<string, string> {
  const value = environment?.vars?.TRUSTED_PUBLIC_KEYS;
  expect(typeof value).toBe("string");
  return JSON.parse(value as string) as Record<string, string>;
}

test("the entry serves the shared Worker", async () => {
  const env: Env = { OTA: createMemoryBucket(), ADMIN_TOKEN: "local-token", TRUSTED_PUBLIC_KEYS: "{}" };
  const missing = await worker.fetch(new Request(`https://ota.test/v1/blobs/${"ab".repeat(32)}`), env);
  expect(missing.status).toBe(404);
  const latest = await worker.fetch(
    new Request(`https://ota.test/v1/dev.example.app/ios/production/latest?fingerprint=${"cd".repeat(32)}&install=a`),
    env,
  );
  expect(latest.status).toBe(204);
  const admin = await worker.fetch(new Request("https://ota.test/v1/admin/channels/dev.example.app/ios/production"), env);
  expect(admin.status).toBe(401);
});

test("the template binds R2 and keeps secrets and account values out of git", () => {
  expect(wrangler.r2_buckets?.[0]?.binding).toBe("OTA");
  expect(wrangler.workers_dev).toBe(false);
  expect(wrangler.routes?.[0]?.custom_domain).toBe(true);
  expect(Object.keys(wrangler.vars ?? {})).toEqual(["TRUSTED_PUBLIC_KEYS"]);
  expect(pinnedKeys(wrangler)).toEqual({});
  expect(wrangler.account_id).toBeUndefined();
  expect(wrangler.env).toBeUndefined();
});

test("the example app trusts no committed key and never the test key", () => {
  expect(appConfig.publicKeys).toEqual({});
  expect(Object.keys(appConfig.publicKeys)).not.toContain(testKeyId);
  expect(Object.values(appConfig.publicKeys)).not.toContain(testPublicKey);
});

test("the example app and nitro-ship point at the template's placeholder domain", () => {
  const host = wrangler.routes?.[0]?.pattern;
  expect(appConfig.channel).toBe("production");
  expect(appConfig.baseURL).toBe(`https://${host}`);
  expect(shipConfig.ota?.server).toBe(`https://${host}`);
});
