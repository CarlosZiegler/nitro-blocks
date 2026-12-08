import { rename, rm, writeFile } from "node:fs/promises";
import { readLocalConfig } from "./local-config.ts";

type Platform = "ios" | "android";
interface ObserveResource {
  endpoint: string;
  ingestKey: string;
  requireConsent: boolean;
  testOnlyLoopback?: true;
}

const ingestKeyPattern = /^nik_[0-9a-z]{10,40}$/;
const loopbackHosts: Record<Platform, string> = { ios: "127.0.0.1", android: "10.0.2.2" };

function checkKey(key: string | undefined, source: string): string {
  if (typeof key !== "string" || !ingestKeyPattern.test(key)) {
    throw new Error(`${source} must be a Nitro Cloud ingest key (nik_…)`);
  }
  return key;
}

function checkEndpoint(
  endpoint: string | undefined,
  source: string,
  loopbackHost?: string,
): string {
  let url: URL;
  try {
    url = new URL(endpoint ?? "");
  } catch {
    throw new Error(`${source} must be an absolute URL`);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`${source} must not carry credentials, a query or a fragment`);
  }
  const allowed = loopbackHost
    ? url.protocol === "http:" && url.hostname === loopbackHost && url.port !== ""
    : url.protocol === "https:";
  if (!allowed) {
    throw new Error(
      loopbackHost ? `${source} must be http://${loopbackHost}:<port>` : `${source} must use HTTPS`,
    );
  }
  return url.toString().replace(/\/+$/, "");
}

/**
 * The `nitro-observe.json` resource for a Release build, or undefined when observation is off.
 * A test endpoint from the environment (simulator or emulator loopback only) takes precedence.
 */
export async function observeResource(
  platform: Platform,
  env = process.env,
): Promise<ObserveResource | undefined> {
  const simulator = platform === "ios" && env.PLATFORM_NAME === "iphonesimulator";
  const prefix = platform === "ios" ? "NITRO_OBSERVE_TEST" : "NITRO_OBSERVE_ANDROID_TEST";
  const testEndpoint = env[`${prefix}_ENDPOINT`];
  const testKey = env[`${prefix}_KEY`];
  if ((platform === "android" || simulator) && testEndpoint && testKey) {
    return {
      endpoint: checkEndpoint(testEndpoint, `${prefix}_ENDPOINT`, loopbackHosts[platform]),
      ingestKey: checkKey(testKey, `${prefix}_KEY`),
      requireConsent: false,
      testOnlyLoopback: true,
    };
  }
  const { observe } = await readLocalConfig(env);
  const endpoint = env.NITRO_OBSERVE_ENDPOINT ?? observe?.endpoint;
  const ingestKey =
    env[`NITRO_OBSERVE_${platform.toUpperCase()}_INGEST_KEY`] ?? observe?.ingestKeys?.[platform];
  if (!endpoint || !ingestKey) return undefined;
  const consent = env.NITRO_OBSERVE_REQUIRE_CONSENT;
  if (consent !== undefined && consent !== "true" && consent !== "false") {
    throw new Error("NITRO_OBSERVE_REQUIRE_CONSENT must be true or false.");
  }
  return {
    endpoint: checkEndpoint(endpoint, "NitroObserve endpoint"),
    ingestKey: checkKey(ingestKey, "NitroObserve ingest key"),
    requireConsent: consent === undefined ? observe?.requireConsent !== false : consent === "true",
  };
}

/** Writes the resource, or removes a stale one so a disabled build never ships an old endpoint. */
export async function writeObserveResource(platform: Platform, output: string, env = process.env) {
  const resource = await observeResource(platform, env);
  if (!resource) {
    await rm(output, { force: true });
    return;
  }
  const staging = `${output}.${process.pid}.tmp`;
  await writeFile(staging, `${JSON.stringify(resource, null, 2)}\n`);
  await rename(staging, output);
}

if (import.meta.main) {
  const [platform, output] = process.argv.slice(2);
  if ((platform !== "ios" && platform !== "android") || !output) {
    throw new Error("Usage: resource.ts <ios|android> <output>");
  }
  await writeObserveResource(platform, output);
}
