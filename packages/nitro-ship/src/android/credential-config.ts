import { mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AndroidConfig, Context, SecretRef, ShipConfig } from "../core/types.ts";
import { AndroidShipError, outsideRepo, readSecret } from "./shared.ts";
import type { KeystoreRefs } from "./signing.ts";

type PlayConfig = NonNullable<AndroidConfig["play"]>;

export function defaultKeystore(applicationId: string): KeystoreRefs {
  const service = `nitro-ship.android.${applicationId}`;
  return {
    path: { keychain: { service, account: "upload-keystore-path" } },
    storePassword: { keychain: { service, account: "upload-store-password" } },
    keyPassword: { keychain: { service, account: "upload-key-password" } },
    keyAlias: "upload",
  };
}

export async function playSetup(ctx: Context, configured?: PlayConfig): Promise<PlayConfig> {
  if (configured) return configured;
  if (ctx.dryRun)
    return { serviceAccount: { file: "[redacted]" }, track: "internal", releaseStatus: "draft" };
  const path = await readSecret(
    ctx,
    { env: "NITRO_SHIP_PLAY_SERVICE_ACCOUNT_FILE" },
    "NITRO_SHIP_PLAY_SERVICE_ACCOUNT_FILE",
  );
  return {
    serviceAccount: { file: await outsideRepo(ctx, path, "the Play service-account JSON") },
    track: "internal",
    releaseStatus: "draft",
  };
}

export async function writableRef(ctx: Context, ref: SecretRef): Promise<void> {
  if ("keychain" in ref) return;
  if ("file" in ref) {
    await outsideRepo(ctx, ref.file, "the writable Android credential file");
    return;
  }
  throw new AndroidShipError(
    "ANDROID_CREDENTIAL_DESTINATION",
    "Resolve the supplied signing references or use Keychain or external file references for credentials setup.",
  );
}

export async function recordCredentials(
  ctx: Context,
  keystore?: KeystoreRefs,
  play?: PlayConfig,
): Promise<void> {
  if (!keystore && !play) return;
  if (ctx.dryRun) {
    ctx.log.info("Record Android signing and Play service-account references in nitro-ship.json.");
    return;
  }
  const path = join(ctx.root, "nitro-ship.json");
  let scratch: string | undefined;
  try {
    const source = await readFile(path, "utf8");
    // Core has already loaded and validated this file. Keep fields outside the Android patch intact.
    const config = JSON.parse(source) as ShipConfig;
    const profile = config.profiles[ctx.profileName];
    const applicationId = profile?.android?.applicationId ?? config.android?.applicationId;
    const current =
      config.android?.applicationId === applicationId ? config.android : profile?.android;
    if (
      !profile ||
      !current ||
      applicationId !== ctx.android?.applicationId ||
      (keystore && (profile?.android?.keystore || config.android?.keystore)) ||
      (play && (profile?.android?.play || config.android?.play))
    ) {
      throw new Error("Android configuration changed during credentials setup");
    }
    Object.assign(current, { ...(keystore ? { keystore } : {}), ...(play ? { play } : {}) });
    const mode = (await stat(path)).mode & 0o777;
    scratch = await mkdtemp(join(ctx.root, ".nitro-ship-config-"));
    const pending = join(scratch, "nitro-ship.json");
    await writeFile(pending, `${JSON.stringify(config, null, 2)}\n`, { mode });
    if ((await readFile(path, "utf8")) !== source) throw new Error("Configuration changed");
    await rename(pending, path);
  } catch {
    throw new AndroidShipError(
      "ANDROID_CREDENTIAL_CONFIG",
      "Could not update nitro-ship.json. Check the Android profile and write access, then rerun credentials setup.",
    );
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true });
  }
}
