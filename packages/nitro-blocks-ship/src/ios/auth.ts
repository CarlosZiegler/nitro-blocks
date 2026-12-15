import { createPrivateKey } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { extname, isAbsolute, join } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import type { Context, CredentialOptions, SecretRef } from "../core/types.ts";
import { IosError, iosConfig, parseJson, record, runIos, withIosFileError } from "./shared.ts";
import { signingReport, type SigningReport } from "./signing.ts";

const keyFix =
  "Check ios.appStoreConnect.apiKey.privateKey or run nitro-ship credentials --platform ios.";

function assertPrivateKey(value: string): void {
  try {
    const key = createPrivateKey(value);
    if (key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1")
      return;
  } catch {
    // Keep parser diagnostics and key material out of user-visible errors.
  }
  throw new IosError(
    `The App Store Connect key must be an Apple .p8 EC P-256 private key. ${keyFix}`,
  );
}

export async function readPrivateKey(ctx: Context, ref: SecretRef): Promise<string> {
  let value: string;
  try {
    value = await ctx.secrets.get(ref);
  } catch {
    throw new IosError(`Could not read the App Store Connect private key. ${keyFix}`);
  }
  assertPrivateKey(value);
  return value;
}

type IosCredentialOptions = CredentialOptions;

export async function credentials(
  ctx: Context,
  options: IosCredentialOptions,
): Promise<SigningReport | undefined> {
  await checkKey(ctx, options);
  return auditSigning(ctx, options);
}

/** Reads certificates, profiles and devices through the API key. Only --repair failures are fatal. */
async function auditSigning(
  ctx: Context,
  { repair = false, yes = false }: IosCredentialOptions,
): Promise<SigningReport | undefined> {
  const apiKey = iosConfig(ctx).appStoreConnect?.apiKey;
  if (apiKey && !apiKey.issuerId) {
    if (repair) {
      throw new IosError(
        "Individual API keys cannot read provisioning resources. Configure a team key with an issuerId to use --repair.",
      );
    }
    ctx.log.info("Skipped the signing audit: individual API keys cannot read provisioning resources.");
    return undefined;
  }
  ctx.log.step("Check distribution certificates, provisioning profiles and ad hoc devices.");
  try {
    return await signingReport(ctx, { repair, yes });
  } catch (error) {
    if (repair || !(error instanceof IosError)) throw error;
    ctx.log.warn(`Could not read signing assets: ${error.message}`);
    return undefined;
  }
}

async function checkKey(ctx: Context, options: IosCredentialOptions): Promise<void> {
  const apiKey = iosConfig(ctx).appStoreConnect?.apiKey;
  if (!apiKey) {
    const fix =
      "Configure ios.appStoreConnect.apiKey in nitro-ship.json or register an asc profile with asc auth login.";
    const { stdout } = await runIos(ctx, "asc", ["auth", "status", "--output", "json"], fix, {
      quiet: true,
    });
    if (!ctx.dryRun) {
      const status = record(parseJson(stdout, "asc auth status"));
      if (
        status?.environmentCredentialsComplete !== true &&
        (!Array.isArray(status?.credentials) || status.credentials.length === 0)
      ) {
        throw new IosError(`App Store Connect credentials are missing. ${fix}`);
      }
    }
    ctx.log.info(
      "asc uses its existing authentication settings. Xcode automatic signing needs an Xcode account when no team key is configured.",
    );
    return;
  }
  if (ctx.dryRun) {
    ctx.log.info(
      "Would check the configured .p8 reference and import from a local .p8 file if prompted for a missing Keychain entry.",
    );
    return;
  }

  const ref = apiKey.privateKey;
  if ("keychain" in ref && !(await withIosFileError(ctx.secrets.has(ref), keyFix))) {
    if (!options.interactive || !stdin.isTTY) {
      throw new IosError(
        "The configured Keychain entry is missing. Run nitro-ship credentials --platform ios in a terminal to import the Apple .p8 file.",
      );
    }
    const prompt = createInterface({ input: stdin, output: stdout });
    let path: string;
    try {
      path = (await prompt.question("Absolute path to the downloaded Apple .p8 key: ")).trim();
    } finally {
      prompt.close();
    }
    if (!isAbsolute(path) || extname(path) !== ".p8") {
      throw new IosError("Enter the absolute path to the downloaded Apple .p8 file.");
    }
    const value = await readPrivateKey(ctx, { file: path });
    await withIosFileError(
      ctx.secrets.set(ref, value),
      "Could not save the key. Unlock the login Keychain and retry.",
    );
  } else {
    await readPrivateKey(ctx, ref);
  }
  ctx.log.success(
    "App Store Connect .p8 reference is ready. asc uses the reference for authentication and Xcode manages signing automatically.",
  );
}

export async function withXcodeKey<T>(
  ctx: Context,
  action: (args: string[]) => Promise<T>,
): Promise<T> {
  const key = iosConfig(ctx).appStoreConnect?.apiKey;
  const issuerId = key?.issuerId;
  if (!key || !issuerId) {
    if (key)
      ctx.log.info(
        "Xcode requires an issuer ID for API-key signing. Automatic signing will use the account in Xcode Settings.",
      );
    return action([]);
  }
  const keyArgs = (path: string) => [
    "-authenticationKeyPath",
    path,
    "-authenticationKeyID",
    key.keyId,
    "-authenticationKeyIssuerID",
    issuerId,
  ];
  if (ctx.dryRun) return action(keyArgs(join(ctx.workDir, "ios-key-<temporary>", "AuthKey.p8")));

  const value = await readPrivateKey(ctx, key.privateKey);
  const directory = await withIosFileError(
    mkdtemp(join(ctx.workDir, "ios-key-")),
    "Could not create the temporary Xcode key directory. Check scratch-directory permissions.",
  );
  try {
    const path = join(directory, "AuthKey.p8");
    await withIosFileError(
      writeFile(path, value, { mode: 0o600, flag: "wx" }),
      "Could not write the temporary Xcode key file. Check scratch-directory permissions.",
    );
    return await action(keyArgs(path));
  } finally {
    await withIosFileError(
      rm(directory, { recursive: true, force: true }),
      "Could not remove the temporary Xcode key directory. Remove the run's scratch directory immediately.",
    );
  }
}
