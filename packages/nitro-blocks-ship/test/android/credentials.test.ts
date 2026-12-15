import { expect, test } from "bun:test";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defaultKeystore, recordCredentials } from "../../src/android/credential-config.ts";
import { androidProvider } from "../../src/android/index.ts";
import { loadConfig, resolveProfile } from "../../src/core/config.ts";
import { tempProject } from "./fixture.ts";

test("imports signing and Play references for all profiles despite a production module override", async () => {
  await tempProject(async (fixture, directory) => {
    const { ctx } = fixture;
    delete fixture.android.keystore;
    delete fixture.android.play;
    ctx.config.profiles.preview = { distribution: "internal" };
    ctx.config.profiles.production.android = { module: "app" };
    Object.assign(ctx, resolveProfile(ctx.config, "production"));
    const path = join(directory, "upload.jks");
    const accountPath = join(directory, "account.json");
    await writeFile(path, "fake keystore");
    const configPath = join(ctx.root, "nitro-ship.json");
    await writeFile(configPath, JSON.stringify(ctx.config));
    fixture.secret({ env: "NITRO_SHIP_ANDROID_IMPORT_PATH" }, path);
    fixture.secret({ env: "NITRO_SHIP_ANDROID_IMPORT_KEY_ALIAS" }, "existing-alias");
    fixture.secret({ env: "NITRO_SHIP_ANDROID_IMPORT_STORE_PASSWORD" }, "store-password");
    fixture.secret({ env: "NITRO_SHIP_ANDROID_IMPORT_KEY_PASSWORD" }, "key-password");
    fixture.secret({ env: "NITRO_SHIP_PLAY_SERVICE_ACCOUNT_FILE" }, accountPath);
    fixture.secret(
      { file: accountPath },
      JSON.stringify({
        type: "service_account",
        client_email: "test@example.test",
        private_key: "fake-private-key",
      }),
    );
    await androidProvider.credentials(ctx, { interactive: false });
    expect(fixture.calls).toEqual([]);
    expect(fixture.sets.map(({ value }) => value)).toEqual([
      "store-password",
      "key-password",
      path,
    ]);
    const file = await readFile(configPath, "utf8");
    const stored = JSON.parse(file);
    expect(stored.android.play).toEqual({
      serviceAccount: { file: accountPath },
      track: "internal",
      releaseStatus: "draft",
    });
    expect(stored.android.keystore).toMatchObject({
      keyAlias: "existing-alias",
      path: { keychain: { account: "upload-keystore-path" } },
    });
    expect(stored.android.keystore.storePassword.keychain.account).toBe("upload-store-password");
    expect(stored.android.keystore.keyPassword.keychain.account).toBe("upload-key-password");
    const config = await loadConfig(ctx.root);
    expect(config.profiles.production.android).toEqual({ module: "app" });
    expect(resolveProfile(config, "preview").android).toMatchObject({
      keystore: stored.android.keystore,
      play: stored.android.play,
    });
    expect(file).not.toContain('"store-password"');
    expect(file).not.toContain("fake-private-key");
    expect(JSON.stringify(fixture.plan)).not.toContain(path);
  });
});

test.each(["profile-only configuration", "different application ID"])(
  "keeps signing references scoped to a %s",
  async (scope) => {
    await tempProject(async ({ ctx, android }) => {
      const applicationId = "com.example.nitroui.variant";
      delete android.keystore;
      if (scope === "profile-only configuration") delete ctx.config.android;
      ctx.config.profiles.production.android = { projectDir: android.projectDir, applicationId };
      Object.assign(ctx, resolveProfile(ctx.config, "production"));
      await writeFile(join(ctx.root, "nitro-ship.json"), JSON.stringify(ctx.config));
      const keystore = defaultKeystore(applicationId);

      await recordCredentials(ctx, keystore);

      const config = await loadConfig(ctx.root);
      expect(config.android).toEqual(ctx.config.android);
      expect(config.profiles.production.android?.keystore).toEqual(keystore);
    });
  },
);

test("plans keytool generation with password file modifiers", async () => {
  await tempProject(async (fixture) => {
    await androidProvider.credentials(fixture.ctx, { interactive: false });
    expect(fixture.calls.map(({ command, args }) => [command, ...args])).toEqual([
      [
        "keytool",
        "-genkeypair",
        "-keystore",
        join(fixture.ctx.workDir, "android-key", "upload.jks"),
        "-storetype",
        "JKS",
        "-alias",
        "upload",
        "-keyalg",
        "RSA",
        "-keysize",
        "2048",
        "-validity",
        "10000",
        "-dname",
        "CN=com.example.nitroui Upload",
        "-storepass:file",
        join(fixture.ctx.workDir, "android-key", "store.pass"),
        "-keypass:file",
        join(fixture.ctx.workDir, "android-key", "key.pass"),
      ],
    ]);
    expect(fixture.calls[0].options?.env).toBeUndefined();
    expect(fixture.gets).toEqual([]);
    expect(fixture.sets).toEqual([]);
  }, true);
});

test("keytool reads generated passwords from 0600 files that are removed afterwards", async () => {
  await tempProject(async (fixture) => {
    const { generateKey } = await import("../../src/android/credentials.ts");
    const directory = join(fixture.ctx.workDir, "android-key");
    await mkdir(directory, { mode: 0o700 });
    const seen: string[] = [];
    fixture.run(async ({ args, options }) => {
      const spawned = JSON.stringify([args, options?.env ?? {}]);
      expect(spawned).not.toContain("generated-store-secret");
      expect(spawned).not.toContain("generated-key-secret");
      for (const flag of ["-storepass:file", "-keypass:file"]) {
        const file = args[args.indexOf(flag) + 1];
        expect((await stat(file)).mode & 0o777).toBe(0o600);
        seen.push(await readFile(file, "utf8"));
      }
      return { code: 0, stdout: "", stderr: "" };
    });
    await generateKey(
      fixture.ctx,
      "com.example.nitroui",
      "upload",
      join(directory, "upload.jks"),
      "generated-store-secret",
      "generated-key-secret",
    );
    expect(seen).toEqual(["generated-store-secret", "generated-key-secret"]);
    expect(await readdir(directory)).toEqual([]);
  });
});
