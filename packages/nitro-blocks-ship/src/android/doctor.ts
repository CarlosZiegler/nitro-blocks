import { constants } from "node:fs";
import { join } from "node:path";
import { resolveNitroUi } from "../core/doctor.ts";
import type { Context, DoctorCheck } from "../core/types.ts";
import { playServiceAccount, playToken } from "./oauth.ts";
import { androidProject, androidSdk, moduleBuildFile } from "./project.ts";
import { androidConfig, AndroidShipError, isDirectory, isFile } from "./shared.ts";
import { readKeystore } from "./signing.ts";

function check(name: string, ok: boolean, message: string, fix: string): DoctorCheck {
  return ok ? { name, ok, message } : { name, ok, message, fix };
}

async function commandCheck(
  ctx: Context,
  command: string,
  args: string[],
  name: string,
  fix: string,
): Promise<DoctorCheck> {
  const result = await ctx.runner
    .run(command, args, { cwd: ctx.root, env: ctx.profile.env, quiet: true })
    .catch(() => undefined);
  const output = `${result?.stdout ?? ""}\n${result?.stderr ?? ""}`;
  const version =
    command === "java"
      ? output.match(/(?:java|openjdk) version "([0-9][\w.+-]*)"/)?.[1]
      : output.trim().match(/^\d+(?:\.\d+)+(?:[-+][\w.+-]+)?$/)?.[0];
  const supported =
    version !== undefined && (command !== "java" || Number(version.split(/[.+-]/)[0]) >= 17);
  const message = version ? `${name} ${version}` : `${name} version could not be verified.`;
  return check(
    name,
    result?.code === 0 && (ctx.dryRun || supported),
    ctx.dryRun ? `Planned ${name} version check.` : message,
    fix,
  );
}

async function localChecks(ctx: Context): Promise<DoctorCheck[]> {
  const project = androidProject(ctx);
  const sdk = androidSdk(ctx);
  const script = await moduleBuildFile(ctx).catch(() => "");
  const sdkVersion = script.match(/^\s*compileSdk(?:Version)?\s*(?:=\s*|\s+)(\d+)\b/m)?.[1];
  const sdkInstalled =
    (await isDirectory(join(sdk, "platforms"))) &&
    (!sdkVersion || (await isFile(join(sdk, "platforms", `android-${sdkVersion}`, "android.jar"))));
  const ndkVersion = script.match(/^\s*ndkVersion\s*(?:=\s*|\s+)["']([\d.]+)["']/m)?.[1];
  const ndkInstalled = ndkVersion
    ? await isFile(join(sdk, "ndk", ndkVersion, "source.properties"))
    : (await isDirectory(join(sdk, "ndk"))) || (await isDirectory(join(sdk, "ndk-bundle")));
  const gradle = await isFile(join(project.root, "gradlew"), constants.R_OK | constants.X_OK);
  const nitro = await resolveNitroUi(ctx.root);
  return [
    check(
      "gradlew",
      gradle,
      gradle ? "Gradle wrapper is executable." : "Gradle wrapper is missing or not executable.",
      "Check android.projectDir and run chmod +x gradlew from that directory.",
    ),
    check(
      "Android Gradle module",
      Boolean(script),
      script ? "Found the Android module build file." : "Android module build file is missing.",
      "Check android.projectDir and android.module.",
    ),
    check(
      "Android SDK",
      sdkInstalled,
      sdkInstalled
        ? "Android SDK is installed."
        : `Android SDK${sdkVersion ? ` platform ${sdkVersion}` : ""} is missing.`,
      "Set ANDROID_HOME and install the app's SDK platform with Android Studio SDK Manager.",
    ),
    check(
      "Android NDK",
      ndkInstalled,
      ndkInstalled
        ? `Android NDK${ndkVersion ? ` ${ndkVersion}` : ""} is installed.`
        : `Android NDK${ndkVersion ? ` ${ndkVersion}` : ""} is missing.`,
      "Install the project's NDK version with Android Studio SDK Manager.",
    ),
    check(
      "nitro-ui",
      Boolean(nitro),
      nitro ? "Found the NitroUI CLI." : "The app's NitroUI CLI is missing.",
      "Install the app dependencies to make node_modules/.bin/nitro-ui available.",
    ),
  ];
}

export async function doctorAndroid(ctx: Context): Promise<DoctorCheck[]> {
  let config;
  try {
    config = androidConfig(ctx);
    androidProject(ctx);
  } catch (error) {
    return [
      check(
        "Android config",
        false,
        error instanceof AndroidShipError ? error.message : "Android config is invalid.",
        "Check the Android settings in nitro-ship.json.",
      ),
    ];
  }
  const local = await Promise.all([
    commandCheck(
      ctx,
      "java",
      ["-version"],
      "java",
      "Install JDK 17 or a newer JDK supported by your Gradle wrapper, and set JAVA_HOME.",
    ),
    commandCheck(
      ctx,
      "bundletool",
      ["version"],
      "bundletool",
      "Install bundletool and make it available on PATH.",
    ),
    localChecks(ctx),
  ]);
  const report: DoctorCheck[] = [local[0], ...local[2], local[1]];
  const signingFix =
    "Run nitro-ship credentials --platform android and check the upload keystore and password references.";
  const playFix =
    "Configure android.play.serviceAccount with an accessible Google service-account JSON key.";
  if (ctx.dryRun) {
    report.push(
      check(
        "Android signing",
        Boolean(config.keystore),
        config.keystore ? "Planned signing reference checks." : "Upload signing is not configured.",
        signingFix,
      ),
    );
    report.push(
      check(
        "Play service account",
        Boolean(config.play),
        config.play
          ? "Planned service-account JSON checks."
          : "Play service account is not configured.",
        playFix,
      ),
    );
    return report;
  }

  try {
    await readKeystore(ctx, config.keystore);
    report.push(
      check(
        "Android signing",
        true,
        "Upload keystore and password references resolve.",
        signingFix,
      ),
    );
  } catch (error) {
    report.push(
      check(
        "Android signing",
        false,
        error instanceof AndroidShipError ? error.message : "Could not resolve upload signing.",
        signingFix,
      ),
    );
  }
  let account;
  try {
    if (!config.play)
      throw new AndroidShipError("PLAY_CONFIG", "Play service account is not configured.");
    account = await playServiceAccount(ctx, config.play.serviceAccount);
    report.push(
      check("Play service account", true, "Service-account JSON has the required fields.", playFix),
    );
  } catch (error) {
    report.push(
      check(
        "Play service account",
        false,
        error instanceof AndroidShipError
          ? error.message
          : "Could not read the Play service account.",
        playFix,
      ),
    );
    return report;
  }
  try {
    await playToken(ctx, account);
    report.push(
      check("Play OAuth", true, "Google issued a token for the Android Publisher scope.", ""),
    );
  } catch (error) {
    report.push(
      check(
        "Play OAuth",
        false,
        error instanceof AndroidShipError ? error.message : "Google did not issue an OAuth token.",
        "Check the service-account key and connection to the Google OAuth endpoint.",
      ),
    );
  }
  return report;
}
