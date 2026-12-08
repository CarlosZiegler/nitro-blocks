import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { BuildResult, Context } from "../core/types.ts";
import { androidProject, androidSdk, versionCode } from "./project.ts";
import { readKeystore } from "./signing.ts";
import { androidConfig, AndroidShipError, runAndroid } from "./shared.ts";

const gradleInit = `gradle.beforeProject { project ->
    if (project.path != gradle.startParameter.projectProperties.get('nitroShipModule')) return

    project.pluginManager.withPlugin('com.android.application') {
        def properties = gradle.startParameter.projectProperties
        def versionCode = Integer.parseInt(properties.get('nitroShipVersionCode'))
        def versionName = properties.get('nitroShipVersionName')
        project.layout.buildDirectory.set(project.file(properties.get('nitroShipBuildDir')))
        def components = project.extensions.getByName('androidComponents')

        components.finalizeDsl { dsl ->
            // Passwords come from 0600 files in nitro-ship's scratch directory, never env or argv.
            def signing = dsl.signingConfigs.maybeCreate('release')
            signing.storeFile = project.file(properties.get('nitroShipKeystore'))
            signing.storePassword = new File(properties.get('nitroShipStorePasswordFile')).getText('UTF-8')
            signing.keyAlias = properties.get('nitroShipKeyAlias')
            signing.keyPassword = new File(properties.get('nitroShipKeyPasswordFile')).getText('UTF-8')
            dsl.buildTypes.getByName('release').signingConfig = signing
            dsl.defaultConfig.versionCode = versionCode
            dsl.defaultConfig.versionName = versionName
        }
        components.onVariants(components.selector().withBuildType('release')) { variant ->
            if (variant.applicationId.get() != properties.get('nitroShipApplicationId')) {
                throw new GradleException('Release applicationId differs from android.applicationId in nitro-ship.json.')
            }
            variant.outputs.each { output ->
                output.versionCode.set(versionCode)
                output.versionName.set(versionName)
            }
        }
    }
}
`;

async function stageBundle(buildDir: string, candidate: string): Promise<void> {
  const output = join(buildDir, "outputs", "bundle", "release");
  const entries = await readdir(output, { withFileTypes: true }).catch(() => []);
  const bundles = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".aab"));
  if (bundles.length !== 1) {
    throw new AndroidShipError(
      "ANDROID_BUILD_OUTPUT",
      "Expected one AAB from bundleRelease. Check the module's release variant and Gradle output.",
    );
  }
  await copyFile(join(output, bundles[0].name), candidate);
}

async function publishArtifact(
  candidate: string,
  outDir: string,
  artifactPath: string,
): Promise<void> {
  await mkdir(outDir, { recursive: true });
  const staging = await mkdtemp(join(outDir, ".android-"));
  try {
    const pending = join(staging, basename(artifactPath));
    await copyFile(candidate, pending, constants.COPYFILE_EXCL);
    await rename(pending, artifactPath);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function buildAndroid(
  ctx: Context,
  options: { buildNumber: string },
): Promise<BuildResult> {
  if (ctx.profile.distribution === "simulator") {
    throw new AndroidShipError(
      "ANDROID_DISTRIBUTION",
      "Use an internal or store profile to build an Android App Bundle.",
    );
  }
  const config = androidConfig(ctx);
  const { root, modulePath } = androidProject(ctx);
  const version = ctx.config.app.version;
  const code = versionCode(options.buildNumber);
  if (code === undefined || !version.trim()) {
    throw new AndroidShipError(
      "ANDROID_BUILD_VERSION",
      "Set app.version and a versionCode between 1 and 2100000000.",
    );
  }
  const buildNumber = String(code);
  const work = join(ctx.workDir, "android-release");
  const initScript = join(work, "release.init.gradle");
  const buildDir = join(work, "gradle-app");
  const candidate = join(work, "release.aab");
  const outDir = join(ctx.root, "build", "nitro-ship");
  const artifactPath = join(outDir, `${config.applicationId}-${buildNumber}.aab`);
  const apks = join(work, "universal.apks");
  // Gradle and bundletool read the passwords from these files. They live in the 0700 scratch
  // directory, are 0600, and are removed with it in the finally block below.
  const storePasswordFile = join(work, "store.pass");
  const keyPasswordFile = join(work, "key.pass");
  const apkDir = join(work, "universal");
  const apkPath = join(outDir, `${config.applicationId}-${buildNumber}-universal.apk`);
  const result = { platform: "android", artifactPath, apkPath, version, buildNumber } as const;

  const environment = { ...ctx.profile.env, ANDROID_HOME: androidSdk(ctx) };
  // NitroUI's Gradle runtime plugin owns release JS, native framework and asset generation.
  const key = ctx.dryRun ? undefined : await readKeystore(ctx, config.keystore);
  const keystore = key?.path ?? "[redacted]";
  const alias = config.keystore?.keyAlias ?? "upload";
  let created = false;
  try {
    if (!ctx.dryRun) {
      await mkdir(work, { mode: 0o700 });
      created = true;
      await writeFile(initScript, gradleInit, { mode: 0o600, flag: "wx" });
      await writeFile(storePasswordFile, key?.storePassword ?? "", { mode: 0o600, flag: "wx" });
      await writeFile(keyPasswordFile, key?.keyPassword ?? "", { mode: 0o600, flag: "wx" });
    }
    await runAndroid(
      ctx,
      "nitro-ui",
      ["prepare"],
      { cwd: ctx.root, env: environment },
      "NitroUI prepare failed. Install the app dependencies and run NitroUI prepare again",
    );
    if (ctx.dryRun)
      ctx.log.info(
        `Gradle's :runtime:bundleReleaseJavaScript runs bun <nitro-ui-cli>/src/cli.ts bundle --root ${JSON.stringify(ctx.root)} --output <gradle-assets>/main.js --android-assets-dir <gradle-images> --platform android --release --static-framework-output <gradle-framework>/NitroUIFramework.c`,
      );
    await runAndroid(
      ctx,
      "./gradlew",
      [
        "--no-daemon",
        "--no-configuration-cache",
        "--init-script",
        initScript,
        `-PnitroShipModule=${modulePath}`,
        `-PnitroShipBuildDir=${buildDir}`,
        `-PnitroShipApplicationId=${config.applicationId}`,
        `-PnitroShipVersionCode=${buildNumber}`,
        `-PnitroShipVersionName=${version}`,
        `-PnitroShipKeystore=${keystore}`,
        `-PnitroShipKeyAlias=${alias}`,
        `-PnitroShipStorePasswordFile=${storePasswordFile}`,
        `-PnitroShipKeyPasswordFile=${keyPasswordFile}`,
        `${modulePath}:bundleRelease`,
      ],
      { cwd: root, env: environment, redact: [keystore] },
      "Gradle bundleRelease failed. Check the JDK, Android SDK/NDK and upload signing settings",
    );
    if (ctx.dryRun)
      ctx.log.info(
        `Stage the release AAB from ${join(buildDir, "outputs", "bundle", "release")} at ${candidate}`,
      );
    else await stageBundle(buildDir, candidate);
    await runAndroid(
      ctx,
      "bundletool",
      ["validate", `--bundle=${candidate}`],
      { cwd: root, env: environment },
      "Bundle validation failed. Install bundletool and verify the Gradle release output",
    );
    // A universal APK signed with the upload key installs on any device or emulator for
    // internal sharing. Play installs use Play's app-signing key, so the two cannot update each other.
    await runAndroid(
      ctx,
      "bundletool",
      [
        "build-apks",
        `--bundle=${candidate}`,
        `--output=${apks}`,
        "--mode=universal",
        `--ks=${keystore}`,
        `--ks-key-alias=${alias}`,
        `--ks-pass=file:${storePasswordFile}`,
        `--key-pass=file:${keyPasswordFile}`,
      ],
      {
        cwd: root,
        env: environment,
        redact: [keystore],
      },
      "bundletool could not build the universal APK. Check the upload keystore and bundletool version",
    );
    await runAndroid(
      ctx,
      "unzip",
      ["-q", "-o", apks, "universal.apk", "-d", apkDir],
      { cwd: root },
      "Could not extract universal.apk from the bundletool APK set",
    );
    if (ctx.dryRun) ctx.log.info(`Copy the validated AAB to ${artifactPath} and the APK to ${apkPath}`);
    else {
      await publishArtifact(candidate, outDir, artifactPath);
      await publishArtifact(join(apkDir, "universal.apk"), outDir, apkPath);
    }
    return result;
  } catch (error) {
    if (error instanceof AndroidShipError) throw error;
    throw new AndroidShipError(
      "ANDROID_BUILD_FILES",
      "Check write access to the build output and nitro-ship scratch directories.",
    );
  } finally {
    if (created) await rm(work, { recursive: true, force: true });
  }
}
