import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { chmod, copyFile, mkdir, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Context, SecretRef } from "../core/types.ts";
import { defaultKeystore, playSetup, recordCredentials, writableRef } from "./credential-config.ts";
import { playServiceAccount } from "./oauth.ts";
import { androidConfig, AndroidShipError, outsideRepo, readSecret, runAndroid } from "./shared.ts";
import { keystorePath, readKeystore } from "./signing.ts";
import type { KeystoreRefs } from "./signing.ts";

const importPath = { env: "NITRO_SHIP_ANDROID_IMPORT_PATH" };
const importAlias = { env: "NITRO_SHIP_ANDROID_IMPORT_KEY_ALIAS" };

function refId(ref: SecretRef): string {
  if ("keychain" in ref)
    return JSON.stringify(["keychain", ref.keychain.service, ref.keychain.account]);
  return JSON.stringify(ref);
}

async function store(ctx: Context, ref: SecretRef, value: string): Promise<void> {
  await ctx.secrets.set(ref, value).catch(() => {
    throw new AndroidShipError(
      "ANDROID_CREDENTIAL_STORE",
      "Could not store an Android credential. Check access to the configured Keychain or external file reference.",
    );
  });
}

export async function generateKey(
  ctx: Context,
  applicationId: string,
  alias: string,
  filename: string,
  storePassword: string,
  keyPassword: string,
): Promise<void> {
  // keytool reads both passwords from 0600 files next to the new keystore, in the 0700
  // credential scratch directory, so neither appears in argv or the child environment.
  const storePasswordFile = join(dirname(filename), "store.pass");
  const keyPasswordFile = join(dirname(filename), "key.pass");
  try {
    if (!ctx.dryRun) {
      await writeFile(storePasswordFile, storePassword, { mode: 0o600, flag: "wx" });
      await writeFile(keyPasswordFile, keyPassword, { mode: 0o600, flag: "wx" });
    }
    await runKeytool(ctx, applicationId, alias, filename, storePasswordFile, keyPasswordFile, [
      storePassword,
      keyPassword,
    ]);
  } finally {
    if (!ctx.dryRun) await Promise.all([rm(storePasswordFile, { force: true }), rm(keyPasswordFile, { force: true })]);
  }
}

async function runKeytool(
  ctx: Context,
  applicationId: string,
  alias: string,
  filename: string,
  storePasswordFile: string,
  keyPasswordFile: string,
  redact: string[],
): Promise<void> {
  await runAndroid(
    ctx,
    "keytool",
    [
      "-genkeypair",
      "-keystore",
      filename,
      "-storetype",
      "JKS",
      "-alias",
      alias,
      "-keyalg",
      "RSA",
      "-keysize",
      "2048",
      "-validity",
      "10000",
      "-dname",
      `CN=${applicationId} Upload`,
      "-storepass:file",
      storePasswordFile,
      "-keypass:file",
      keyPasswordFile,
    ],
    // Registers the new passwords with the redactor before keytool runs or prints anything.
    { cwd: ctx.workDir, quiet: true, redact },
    "keytool could not generate the upload keystore. Check the installed JDK and configured key alias",
  );
}

async function generateKeystore(
  ctx: Context,
  applicationId: string,
  refs: KeystoreRefs,
): Promise<void> {
  const target = await outsideRepo(
    ctx,
    join(homedir(), ".nitro-ship", "android", applicationId, "upload.jks"),
    "the upload keystore",
  );
  const directory = dirname(target);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const lock = join(directory, ".setup");
  await mkdir(lock, { mode: 0o700 }).catch(() => {
    throw new AndroidShipError(
      "ANDROID_KEYSTORE_SETUP",
      "Another credentials setup may be active. Check for an existing .setup directory alongside the upload keystore before retrying.",
    );
  });
  let scratch: string | undefined;
  let copied = false;
  try {
    if (await ctx.secrets.has(refs.path)) {
      await readKeystore(ctx, refs);
      return;
    }
    if (await stat(target).catch(() => undefined)) {
      throw new AndroidShipError(
        "ANDROID_KEYSTORE_EXISTS",
        "An upload keystore already exists. Import that keystore to restore its credential references.",
      );
    }
    const password = async (ref: SecretRef, label: string) =>
      (await ctx.secrets.has(ref))
        ? readSecret(ctx, ref, label)
        : randomBytes(24).toString("base64url");
    const storePassword = await password(refs.storePassword, "keystore password");
    // A caller can use one reference for both passwords.
    const keyPassword =
      refId(refs.storePassword) === refId(refs.keyPassword)
        ? storePassword
        : await password(refs.keyPassword, "upload key password");
    const keyWorkDir = join(ctx.workDir, "android-key");
    await mkdir(keyWorkDir, { mode: 0o700 });
    scratch = keyWorkDir;
    const pending = join(scratch, "upload.jks");
    await generateKey(ctx, applicationId, refs.keyAlias, pending, storePassword, keyPassword);
    await chmod(pending, 0o600);
    await store(ctx, refs.storePassword, storePassword);
    await store(ctx, refs.keyPassword, keyPassword);
    await copyFile(pending, target, constants.COPYFILE_EXCL);
    copied = true;
    await store(ctx, refs.path, target);
  } catch (error) {
    if (copied) await rm(target, { force: true });
    throw error;
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true });
    await rmdir(lock);
  }
}

async function importKeystore(ctx: Context, refs: KeystoreRefs): Promise<void> {
  const [path, storePassword, keyPassword] = await Promise.all([
    readSecret(ctx, importPath, "NITRO_SHIP_ANDROID_IMPORT_PATH"),
    readSecret(
      ctx,
      { env: "NITRO_SHIP_ANDROID_IMPORT_STORE_PASSWORD" },
      "NITRO_SHIP_ANDROID_IMPORT_STORE_PASSWORD",
    ),
    readSecret(
      ctx,
      { env: "NITRO_SHIP_ANDROID_IMPORT_KEY_PASSWORD" },
      "NITRO_SHIP_ANDROID_IMPORT_KEY_PASSWORD",
    ),
  ]);
  const filename = await keystorePath(ctx, path);
  if (refId(refs.storePassword) === refId(refs.keyPassword) && storePassword !== keyPassword) {
    throw new AndroidShipError(
      "ANDROID_CREDENTIAL_PASSWORDS",
      "Configure distinct signing password references when importing different passwords.",
    );
  }
  if (await ctx.secrets.has(refs.path)) {
    const current = await readKeystore(ctx, refs);
    if (
      current.path !== filename ||
      current.keyPassword !== keyPassword ||
      current.storePassword !== storePassword
    ) {
      throw new AndroidShipError(
        "ANDROID_KEYSTORE_EXISTS",
        "The configured credential references already point to an upload keystore. Use distinct references to import another.",
      );
    }
    return;
  }
  await store(ctx, refs.storePassword, storePassword);
  await store(ctx, refs.keyPassword, keyPassword);
  await store(ctx, refs.path, filename);
}

export async function credentialsAndroid(ctx: Context): Promise<void> {
  const config = androidConfig(ctx);
  const refs = config.keystore ?? defaultKeystore(config.applicationId);
  if ([refs.storePassword, refs.keyPassword].some((ref) => refId(ref) === refId(refs.path))) {
    throw new AndroidShipError(
      "ANDROID_CREDENTIAL_REFS",
      "Use a separate secret reference for the upload keystore path.",
    );
  }
  const play = await playSetup(ctx, config.play);
  if (ctx.dryRun) {
    ctx.log.info("If the upload keystore needs generation and no import is requested, run:");
    await generateKey(
      ctx,
      config.applicationId,
      refs.keyAlias,
      join(ctx.workDir, "android-key", "upload.jks"),
      "[redacted]",
      "[redacted]",
    );
    await recordCredentials(
      ctx,
      config.keystore ? undefined : refs,
      config.play ? undefined : play,
    );
    return;
  }
  await playServiceAccount(ctx, play.serviceAccount);
  try {
    const importing = await ctx.secrets.has(importPath);
    if (importing && !config.keystore && (await ctx.secrets.has(importAlias))) {
      refs.keyAlias = await readSecret(ctx, importAlias, "NITRO_SHIP_ANDROID_IMPORT_KEY_ALIAS");
    }
    if (!importing && (await ctx.secrets.has(refs.path))) {
      await readKeystore(ctx, refs);
    } else {
      await Promise.all(
        [refs.path, refs.storePassword, refs.keyPassword].map((ref) => writableRef(ctx, ref)),
      );
      if (importing) await importKeystore(ctx, refs);
      else await generateKeystore(ctx, config.applicationId, refs);
    }
    await recordCredentials(
      ctx,
      config.keystore ? undefined : refs,
      config.play ? undefined : play,
    );
  } catch (error) {
    if (error instanceof AndroidShipError) throw error;
    throw new AndroidShipError(
      "ANDROID_CREDENTIALS",
      "Check access to the Android credentials, upload keystore directory, and nitro-ship scratch directory.",
    );
  }
  ctx.log.success("Android upload keystore and Play service-account reference are ready.");
}
