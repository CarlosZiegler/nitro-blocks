import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { shipCloudConfig } from "../observe/local-config.ts";
import { observeResource, writeObserveResource } from "../observe/resource.ts";

const cloud = {
  url: "https://cloud.example.test",
  projectId: "prj_testproject",
  token: { env: "TEST_TOKEN" },
};
const observe = {
  endpoint: "https://observe.example.test/",
  ingestKeys: { ios: "nik_testkeyforios", android: "nik_testkeyforandroid" },
  requireConsent: true,
};

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "example-cloud-config-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "local.json");
  return {
    directory,
    env: { NITRO_EXAMPLE_CLOUD_CONFIG: path },
    output: join(directory, "nitro-observe.json"),
    write: (data) => writeFile(path, JSON.stringify(data)),
  };
}

async function shipWrapper(t) {
  const { directory, env, write } = await fixture(t);
  // Print the forwarded arguments, then the config file Nitro Ship would read.
  const stub = [
    "#!/bin/sh",
    'printf "%s\\n" "$@"',
    'for last; do :; done',
    'if [ -f "$last" ]; then while IFS= read -r line || [ -n "$line" ]; do printf "%s\\n" "$line"; done < "$last"; fi',
    "",
  ].join("\n");
  await writeFile(join(directory, "nitro-ship"), stub, { mode: 0o700 });
  const wrapper = fileURLToPath(new URL("./ship.mjs", import.meta.url));
  const run = (args, extra = {}) => {
    const lines = execFileSync(process.execPath, [wrapper, ...args], {
      encoding: "utf8",
      env: { ...env, PATH: directory, ...extra },
    })
      .trimEnd()
      .split("\n");
    const config = lines.findIndex((line) => line.startsWith("{"));
    return config < 0
      ? { forwarded: lines }
      : { forwarded: lines.slice(0, config), config: JSON.parse(lines.slice(config).join("\n")) };
  };
  return { directory, write, run };
}

const build = ["build", "--platform", "ios", "--dry-run"];
const localShipConfig = {
  app: { name: "Private", version: "1.0.0" },
  profiles: { production: { distribution: "store" } },
};

test("the Ship wrapper merges local reporting into the committed config", async (t) => {
  const { write, run } = await shipWrapper(t);
  await write({ cloud });

  const { forwarded, config } = run(build);
  assert.deepEqual(forwarded.slice(0, -1), [...build, "--config"]);
  assert.match(forwarded.at(-1), /nitro-ship\.json$/);
  assert.deepEqual(config.cloud, cloud);

  const explicit = [...build, "--config", "other.json"];
  assert.deepEqual(run(explicit).forwarded, explicit);
});

test("the Ship wrapper prefers a private nitro-ship.local.json as the base config", async (t) => {
  const { directory, write, run } = await shipWrapper(t);
  const local = join(directory, "nitro-ship.local.json");
  await writeFile(local, JSON.stringify(localShipConfig));
  const override = { NITRO_EXAMPLE_SHIP_LOCAL_CONFIG: local };

  // Without reporting settings, the private file is passed as is.
  assert.deepEqual(run(build, override).forwarded, [...build, "--config", local]);
  // Nitro Ship requires the default config path for version --set.
  assert.deepEqual(run(["version", "--set", "1.2.3"], override).forwarded, ["version", "--set", "1.2.3"]);

  await write({ cloud });
  const { forwarded, config } = run(build, override);
  assert.notEqual(forwarded.at(-1), local);
  assert.deepEqual(config, { ...localShipConfig, cloud });

  const explicit = [...build, "--config", "other.json"];
  assert.deepEqual(run(explicit, override).forwarded, explicit);
});

test("missing local settings disable Cloud and remove a stale Observe resource", async (t) => {
  const { env, output } = await fixture(t);
  assert.equal(await shipCloudConfig(env), undefined);
  await writeFile(output, "{}");
  await writeObserveResource("ios", output, env);
  await assert.rejects(readFile(output), { code: "ENOENT" });
});

test("local settings select the correct platform key and keep reporting credentials out of the app", async (t) => {
  const { env, output, write } = await fixture(t);
  await write({ cloud, observe });
  assert.deepEqual(await shipCloudConfig(env), cloud);
  await writeObserveResource("ios", output, env);
  assert.deepEqual(JSON.parse(await readFile(output, "utf8")), {
    endpoint: "https://observe.example.test",
    ingestKey: observe.ingestKeys.ios,
    requireConsent: true,
  });
  assert.equal((await observeResource("android", env)).ingestKey, observe.ingestKeys.android);
});

test("environment values override individual fields and can configure a build without a file", async (t) => {
  const { env, write } = await fixture(t);
  const overrides = {
    ...env,
    NITRO_EXAMPLE_CLOUD_URL: "https://override.example.test",
    NITRO_EXAMPLE_CLOUD_PROJECT_ID: "prj_overrideid",
    NITRO_EXAMPLE_CLOUD_TOKEN_REF: '{"env":"OVERRIDE_TOKEN"}',
    NITRO_OBSERVE_ENDPOINT: "https://override.example.test",
    NITRO_OBSERVE_IOS_INGEST_KEY: "nik_overridekey",
  };
  const expectedCloud = {
    url: overrides.NITRO_EXAMPLE_CLOUD_URL,
    projectId: overrides.NITRO_EXAMPLE_CLOUD_PROJECT_ID,
    token: { env: "OVERRIDE_TOKEN" },
  };
  assert.deepEqual(await shipCloudConfig(overrides), expectedCloud);
  assert.equal(await observeResource("android", overrides), undefined);
  assert.deepEqual(await observeResource("ios", overrides), {
    endpoint: overrides.NITRO_OBSERVE_ENDPOINT,
    ingestKey: overrides.NITRO_OBSERVE_IOS_INGEST_KEY,
    requireConsent: true,
  });

  await write({ cloud, observe });
  assert.deepEqual(
    await shipCloudConfig({ ...env, NITRO_EXAMPLE_CLOUD_URL: overrides.NITRO_EXAMPLE_CLOUD_URL }),
    {
      ...cloud,
      url: overrides.NITRO_EXAMPLE_CLOUD_URL,
    },
  );
  assert.deepEqual(
    await observeResource("android", { ...overrides, NITRO_OBSERVE_REQUIRE_CONSENT: "false" }),
    {
      endpoint: overrides.NITRO_OBSERVE_ENDPOINT,
      ingestKey: observe.ingestKeys.android,
      requireConsent: false,
    },
  );
});

test("simulator loopback inputs take precedence and device builds ignore them", async (t) => {
  const { env, write } = await fixture(t);
  await write({ observe });
  const testEnv = {
    ...env,
    NITRO_OBSERVE_TEST_ENDPOINT: "http://127.0.0.1:8080",
    NITRO_OBSERVE_TEST_KEY: "nik_testloopback",
  };
  assert.deepEqual(await observeResource("ios", { ...testEnv, PLATFORM_NAME: "iphonesimulator" }), {
    endpoint: testEnv.NITRO_OBSERVE_TEST_ENDPOINT,
    ingestKey: testEnv.NITRO_OBSERVE_TEST_KEY,
    requireConsent: false,
    testOnlyLoopback: true,
  });
  assert.equal(
    (await observeResource("ios", { ...testEnv, PLATFORM_NAME: "iphoneos" })).ingestKey,
    observe.ingestKeys.ios,
  );
});

test("invalid inputs produce errors without echoing their values", async (t) => {
  const { env, write } = await fixture(t);
  await write({ observe: { ...observe, endpoint: "https://private.example.test/?token=private" } });
  await assert.rejects(observeResource("ios", env), {
    message: "NitroObserve endpoint must not carry credentials, a query or a fragment",
  });
  await assert.rejects(
    shipCloudConfig({
      ...env,
      NITRO_EXAMPLE_CLOUD_URL: cloud.url,
      NITRO_EXAMPLE_CLOUD_PROJECT_ID: cloud.projectId,
      NITRO_EXAMPLE_CLOUD_TOKEN_REF: "invalid private text",
    }),
    { message: "NITRO_EXAMPLE_CLOUD_TOKEN_REF must contain valid JSON." },
  );
});
