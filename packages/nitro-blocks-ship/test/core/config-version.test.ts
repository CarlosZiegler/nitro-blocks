import { expect, test } from "bun:test";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig, parseConfig, resolveProfile } from "../../src/core/config.ts";
import { withContext } from "../../src/core/context.ts";
import { init } from "../../src/core/init.ts";
import { readNativeVersion, version } from "../../src/core/version.ts";
import { fromEnvironment } from "../../src/core/xcode-project.ts";
import { copyNativeProjects, fakeRunner, fakeSecrets, inTemp, log } from "./support.ts";

test("validate nested reference shapes with JSON paths", () => {
  expect(() =>
    parseConfig({
      app: { name: "Example", version: "1.0.0" },
      profiles: { production: { distribution: "store" } },
      android: {
        projectDir: "android",
        applicationId: "dev.example.app",
        play: { track: "internal", serviceAccount: { env: "PLAY_KEY", file: "play.json" } },
      },
    }),
  ).toThrow("$.android.play.serviceAccount: provide exactly one");
});

test("profile settings override the base platform and apply the auto-increment default", () => {
  const config = parseConfig({
    app: { name: "Example", version: "1.0.0" },
    ios: {
      project: "ios/Example.xcodeproj",
      scheme: "Example",
      bundleIdentifier: "dev.example.app",
      appStoreConnect: { appId: "10", testflightGroups: ["Old"] },
    },
    profiles: {
      production: {
        distribution: "store",
        ios: { scheme: "Store", appStoreConnect: { testflightGroups: ["New"] } },
      },
      preview: { distribution: "internal" },
    },
  });

  expect(resolveProfile(config, "production")).toMatchObject({
    profile: { autoIncrement: true },
    ios: {
      project: "ios/Example.xcodeproj",
      scheme: "Store",
      appStoreConnect: { testflightGroups: ["New"] },
    },
  });
  expect(resolveProfile(config, "production").ios?.appStoreConnect?.appId).toBeUndefined();
  expect(resolveProfile(config, "preview").profile.autoIncrement).toBe(false);
  expect(() => resolveProfile(config, "toString")).toThrow(
    '$.profiles["toString"]: profile is missing',
  );
});

test("reject incomplete platforms and traversal in profile overrides", () => {
  const app = { name: "Example", version: "1.0" };
  expect(() =>
    parseConfig({
      app,
      profiles: { preview: { distribution: "internal", ios: { scheme: "Only" } } },
    }),
  ).toThrow('$.profiles["preview"].ios.project');
  expect(() =>
    parseConfig({
      app,
      profiles: {
        preview: { distribution: "internal", android: { projectDir: "app/../outside" } },
      },
    }),
  ).toThrow('$.profiles["preview"].android.projectDir');
});

test("report invalid JSON without echoing the input", () =>
  inTemp(async (root) => {
    await writeFile(join(root, "nitro-ship.json"), "{ synthetic-invalid-input }");
    const pending = loadConfig(root);
    await expect(pending).rejects.toThrow("invalid JSON");
    await expect(pending).rejects.not.toThrow("synthetic-invalid-input");
  }));

test("initialize, inspect, and update the example's native versions in a disposable copy", () =>
  inTemp(async (root) => {
    await copyNativeProjects(root);
    const xcode = join(root, "ios/NitroUI.xcodeproj/project.pbxproj");
    const xcodeSource = await readFile(xcode, "utf8");
    await writeFile(
      xcode,
      xcodeSource
        .replace(/\bCURRENT_PROJECT_VERSION = \d+;/g, "CURRENT_PROJECT_VERSION = 5;")
        .replace(
          /\bCODE_SIGN_STYLE = Automatic;/g,
          "CODE_SIGN_STYLE = Automatic;\n\t\t\t\tDEVELOPMENT_TEAM = CORETEAM12;",
        ),
    );
    const gradle = join(root, "android/app/build.gradle.kts");
    const gradleSource = await readFile(gradle, "utf8");
    await writeFile(gradle, gradleSource.replace(/\bversionCode = \d+/, "versionCode = 1"));
    const config = await init(root, { dryRun: false, force: false });
    expect(config.app).toEqual({ name: "NitroUI", version: "1.0.0" });
    expect(config.ios).toMatchObject({
      scheme: "NitroUI",
      bundleIdentifier: "com.example.nitroui",
      teamId: "CORETEAM12",
    });
    expect(config.android?.applicationId).toBe("com.example.nitroui");
    await expect(init(root, { dryRun: false, force: false })).rejects.toThrow("Pass --force");
    expect(await init(root, { dryRun: false, force: true })).toEqual(config);

    const fake = fakeRunner();
    const options = {
      root,
      config,
      profileName: "production",
      runner: fake.runner,
      secrets: fakeSecrets(),
      log,
      dryRun: false,
    };
    await withContext(options, async (ctx) => {
      expect(await readNativeVersion(ctx, "ios")).toEqual({ version: "1.0.0", buildNumber: "5" });
      expect(await readNativeVersion(ctx, "android")).toEqual({ version: "1.0", buildNumber: "1" });
      expect(
        await version({ ...ctx, dryRun: true }, { version: "2", buildNumber: "8" }),
      ).toEqual({
        ios: { version: "2", buildNumber: "8" },
        android: { version: "2", buildNumber: "8" },
      });
      expect((await loadConfig(root)).app.version).toBe("1.0.0");
      await version(ctx, { version: "2.0", buildNumber: "8" });
      expect(await readNativeVersion(ctx, "ios")).toEqual({ version: "2.0", buildNumber: "8" });
      expect(await readNativeVersion(ctx, "android")).toEqual({
        version: "2.0",
        buildNumber: "8",
      });
    });
    expect((await readFile(xcode, "utf8")).match(/CURRENT_PROJECT_VERSION = 8;/g)).toHaveLength(2);
    expect((await loadConfig(root)).app.version).toBe("2.0");
    expect(fake.calls).toEqual([]);
  }));

test("remove the private context directory when a command fails", () =>
  inTemp(async (root) => {
    const config = parseConfig({
      app: { name: "Example", version: "1.0.0" },
      profiles: { production: { distribution: "store" } },
    });
    let scratch = "";
    await expect(
      withContext(
        {
          root,
          config,
          profileName: "production",
          runner: fakeRunner().runner,
          secrets: fakeSecrets(),
          log,
          dryRun: false,
        },
        async (ctx) => {
          scratch = ctx.workDir;
          expect((await stat(scratch)).mode & 0o777).toBe(0o700);
          await writeFile(join(scratch, "fixture"), "synthetic");
          throw new Error("Provider failed.");
        },
      ),
    ).rejects.toThrow("Provider failed.");
    expect(scratch).not.toBe("");
    await expect(stat(scratch)).rejects.toMatchObject({ code: "ENOENT" });
  }));

test("resolve an environment-provided bundle identifier like xcodebuild", () => {
  expect(fromEnvironment("$(APP_ID:default=com.example.app)", {})).toBe("com.example.app");
  expect(fromEnvironment("$(APP_ID:default=com.example.app).tests", { APP_ID: "org.acme.app" })).toBe(
    "org.acme.app.tests",
  );
  expect(fromEnvironment("${APP_ID}", { APP_ID: "org.acme.app" })).toBe("org.acme.app");
  expect(fromEnvironment("$(PRODUCT_NAME)", {})).toBe("$(PRODUCT_NAME)");
  expect(fromEnvironment(undefined)).toBeUndefined();
});
