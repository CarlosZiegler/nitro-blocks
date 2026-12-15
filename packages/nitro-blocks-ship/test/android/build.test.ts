import { expect, test } from "bun:test";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { androidProvider } from "../../src/android/index.ts";
import { tempProject } from "./fixture.ts";

test("prepares once, injects signing into Gradle, validates and publishes the AAB and a universal APK", async () => {
  await tempProject(async (fixture, directory) => {
    const { ctx } = fixture;
    const project = join(ctx.root, "android");
    const work = join(ctx.workDir, "android-release");
    const init = join(work, "release.init.gradle");
    const build = join(work, "gradle-app");
    const output = join(build, "outputs", "bundle", "release");
    const keystore = join(directory, "upload.jks");
    await writeFile(keystore, "fake keystore");
    fixture.secret({ env: "KEY_PATH" }, keystore);
    fixture.secret({ env: "STORE_PASSWORD" }, "fixture-store-password");
    fixture.secret({ env: "KEY_PASSWORD" }, "fixture-key-password");

    fixture.run(async ({ command, args, options }) => {
      // No spawned command receives a signing password in argv or its environment.
      const spawned = JSON.stringify([args, options?.env ?? {}]);
      expect(spawned).not.toContain("fixture-store-password");
      expect(spawned).not.toContain("fixture-key-password");
      if (command === "./gradlew") {
        expect(options?.redact).toEqual([keystore]);
        expect(await readFile(join(work, "store.pass"), "utf8")).toBe("fixture-store-password");
        expect((await stat(join(work, "store.pass"))).mode & 0o777).toBe(0o600);
        const script = await readFile(init, "utf8");
        expect(script).toContain("dsl.buildTypes.getByName('release').signingConfig = signing");
        expect(script).toContain("new File(properties.get('nitroShipStorePasswordFile')).getText('UTF-8')");
        expect(script).not.toContain("System.getenv");
        expect(script).toContain("output.versionCode.set(versionCode)");
        expect(script).not.toContain("fixture-store-password");
        expect((await stat(init)).mode & 0o777).toBe(0o600);
        await mkdir(output, { recursive: true });
        await writeFile(join(output, "example-release.aab"), "aab");
      } else if (command === "bundletool" && args[0] === "build-apks") {
        expect(await readFile(join(work, "store.pass"), "utf8")).toBe("fixture-store-password");
        expect(await readFile(join(work, "key.pass"), "utf8")).toBe("fixture-key-password");
        expect((await stat(join(work, "key.pass"))).mode & 0o777).toBe(0o600);
        expect(options?.redact).toContain(keystore);
        expect(await readFile(args[1].slice("--bundle=".length), "utf8")).toBe("aab");
        await writeFile(args[2].slice("--output=".length), "apks");
      } else if (command === "unzip") {
        await mkdir(join(work, "universal"), { recursive: true });
        await writeFile(join(work, "universal", "universal.apk"), "apk");
      } else {
        if (command === "bundletool") {
          expect(await readFile(args[1].slice("--bundle=".length), "utf8")).toBe("aab");
        }
      }
      return { code: 0, stdout: "", stderr: "" };
    });
    const result = await androidProvider.build(ctx, { buildNumber: "16" });
    expect(
      fixture.calls.map(({ command, args, options }) => [command, ...args, options?.cwd]),
    ).toEqual([
      ["nitro-ui", "prepare", ctx.root],
      [
        "./gradlew",
        "--no-daemon",
        "--no-configuration-cache",
        "--init-script",
        init,
        "-PnitroShipModule=:app",
        `-PnitroShipBuildDir=${build}`,
        "-PnitroShipApplicationId=com.example.nitroui",
        "-PnitroShipVersionCode=16",
        "-PnitroShipVersionName=1.0",
        `-PnitroShipKeystore=${keystore}`,
        "-PnitroShipKeyAlias=upload",
        `-PnitroShipStorePasswordFile=${join(work, "store.pass")}`,
        `-PnitroShipKeyPasswordFile=${join(work, "key.pass")}`,
        ":app:bundleRelease",
        project,
      ],
      ["bundletool", "validate", `--bundle=${join(work, "release.aab")}`, project],
      [
        "bundletool",
        "build-apks",
        `--bundle=${join(work, "release.aab")}`,
        `--output=${join(work, "universal.apks")}`,
        "--mode=universal",
        `--ks=${keystore}`,
        "--ks-key-alias=upload",
        `--ks-pass=file:${join(work, "store.pass")}`,
        `--key-pass=file:${join(work, "key.pass")}`,
        project,
      ],
      ["unzip", "-q", "-o", join(work, "universal.apks"), "universal.apk", "-d", join(work, "universal"), project],
    ]);
    expect(result).toEqual({
      platform: "android",
      artifactPath: join(ctx.root, "build", "nitro-ship", "com.example.nitroui-16.aab"),
      apkPath: join(ctx.root, "build", "nitro-ship", "com.example.nitroui-16-universal.apk"),
      version: "1.0",
      buildNumber: "16",
    });
    expect(await readFile(result.artifactPath, "utf8")).toBe("aab");
    expect(await readFile(result.apkPath!, "utf8")).toBe("apk");
    expect(await stat(work).catch(() => undefined)).toBeUndefined();
  });
});

test("cleans up a failed Gradle build without publishing an artifact", async () => {
  await tempProject(async (fixture, directory) => {
    const keystore = join(directory, "upload.jks");
    await writeFile(keystore, "fake keystore");
    fixture.secret({ env: "KEY_PATH" }, keystore);
    fixture.secret({ env: "STORE_PASSWORD" }, "store-password");
    fixture.secret({ env: "KEY_PASSWORD" }, "key-password");
    fixture.run(async ({ command }) => ({
      code: command === "./gradlew" ? 1 : 0,
      stdout: "",
      stderr: "store-password",
    }));
    await expect(androidProvider.build(fixture.ctx, { buildNumber: "16" })).rejects.toThrow(
      "Check the JDK",
    );
    expect(fixture.calls).toHaveLength(2);
    expect(
      await stat(join(fixture.ctx.workDir, "android-release")).catch(() => undefined),
    ).toBeUndefined();
    expect(await stat(join(fixture.ctx.root, "build")).catch(() => undefined)).toBeUndefined();
  });
});

test("dry build plans the exact tools without resolving signing or writing output", async () => {
  await tempProject(async (fixture) => {
    const { ctx } = fixture;
    await androidProvider.build(ctx, { buildNumber: "16" });
    expect(fixture.gets).toEqual([]);
    expect(fixture.calls.map(({ command }) => command)).toEqual([
      "nitro-ui",
      "./gradlew",
      "bundletool",
      "bundletool",
      "unzip",
    ]);
    expect(fixture.calls[1].args).toContain("-PnitroShipKeystore=[redacted]");
    expect(fixture.calls[3].args).toContain(
      `--key-pass=file:${join(ctx.workDir, "android-release", "key.pass")}`,
    );
    expect(await stat(join(ctx.workDir, "android-release")).catch(() => undefined)).toBeUndefined();
  }, true);
});
