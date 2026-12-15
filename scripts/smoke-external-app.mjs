#!/usr/bin/env node
import distribution from "../packages/registry/distribution.json" with { type: "json" };
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const kit = path.join(root, "packages", distribution.packageName);
const appName = "KitSmoke";
const bundleId = "com.example.kitsmoke";

function parseOptions() {
  const { values } = parseArgs({
    options: {
      "build-only": { type: "boolean" },
      platform: { type: "string" },
      device: { type: "string" },
      work: { type: "string", default: os.tmpdir() },
      out: { type: "string" },
      keep: { type: "boolean" },
    },
  });
  assert(
    values["build-only"]
      ? values.platform === undefined && values.device === undefined
      : ["ios", "android"].includes(values.platform) && values.device,
    "Usage: smoke:external-app --platform <ios|android> --device <id>, or check:external-app-build",
  );
  return values;
}

async function run(command, args, cwd, encoding = "utf8") {
  const started = Date.now();
  try {
    const { stdout } = await exec(command, args, { cwd, encoding, maxBuffer: 64_000_000 });
    return stdout;
  } catch (error) {
    throw new Error(
      `${command} ${args.join(" ")} failed:\n${error.stdout ?? ""}${error.stderr ?? ""}`,
      { cause: error },
    );
  } finally {
    console.log(
      `  ${command} ${args.slice(0, 3).join(" ")} (${Math.round((Date.now() - started) / 1000)} s)`,
    );
  }
}

// A second launch covers several native hosts and the kit's package subpaths.
const componentScreen = `import { useColorScheme, View } from "nitro-ui-renderer";
import { Button } from "${distribution.packageName}/button";
import { LineChart } from "${distribution.packageName}/line-chart";
import { ListGroup } from "${distribution.packageName}/list-row";
import { TextField } from "${distribution.packageName}/text-field";
import { ThemeProvider } from "${distribution.packageName}/theme";

export function App() {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  return (
    <ThemeProvider scheme={scheme}>
      <View layout={{ flex: 1, padding: 16, paddingTop: 72, gap: 12 }}>
        <Button.Root label="Save" onPress={() => {}} />
        <TextField.Root label="Email address" keyboard="email" contentType="email" />
        <ListGroup.Root header="Network">
          <ListGroup.Item itemKey="wifi" label="Wi-Fi" detail="Home" accessory="chevron" onPress={() => {}} />
        </ListGroup.Root>
        <LineChart.Root
          label="Visitors"
          summary="Visitors rose from 1,200 to 3,400."
          categories={["Jan", "Feb", "Mar", "Apr"]}
          series={[{ key: "visits", label: "Visits", values: [1200, 1800, 2600, 3400] }]}
        />
      </View>
    </ThemeProvider>
  );
}
`;

const switchLandmark = { label: "Notifications", switch: true };
const componentLandmarks = ["Save", "Email address", "Wi-Fi", "Visitors"].map((label) => ({
  label,
}));

export function installationScreen(markdown) {
  const section = markdown.split(/^## Wrap the app in ThemeProvider\s*$/m)[1]?.split(/^## /m)[0];
  const screen = section?.match(/^```tsx\r?\n([\s\S]*?)^```$/m)?.[1];
  assert(screen, "Could not read the ThemeProvider example from the installation guide");
  return screen;
}

export function inspectIOS(snapshot, landmarks) {
  const { observation, nodes = [] } = snapshot;
  assert(
    snapshot.appBundleId === bundleId &&
      observation?.mode === "observe-only" &&
      observation.appState === "runningForeground",
    `iOS did not observe ${bundleId} in the foreground`,
  );
  return landmarks
    .filter(
      ({ label, switch: isSwitch }) =>
        !nodes.some(
          (node) =>
            node.label === label &&
            node.rect?.width > 0 &&
            node.rect?.height > 0 &&
            (!isSwitch ||
              (node.type?.toLowerCase() === "switch" &&
                ["1", "on"].includes(String(node.value).toLowerCase()))),
        ),
    )
    .map(({ label }) => label);
}

export function inspectAndroid(windows, tree, landmarks) {
  const focusedPackage = windows.match(/^\s*mCurrentFocus=Window\{[^\n]*?\s([\w.]+)\//m)?.[1];
  assert.equal(focusedPackage, bundleId, "Smoke app does not own the focused Android window");
  const nodes = [...tree.matchAll(/<node\s+([^<>]+)>/g)].map(([, attributes]) =>
    Object.fromEntries(
      [...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]),
    ),
  );
  return landmarks
    .filter(
      ({ label, switch: isSwitch }) =>
        !nodes.some((node) => {
          const bounds = node.bounds?.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/);
          return (
            node.package === bundleId &&
            (node.text === label || node["content-desc"] === label) &&
            bounds &&
            Number(bounds[1]) < Number(bounds[3]) &&
            Number(bounds[2]) < Number(bounds[4]) &&
            (!isSwitch ||
              (/switch$/i.test(node.class) && node.checkable === "true" && node.checked === "true"))
          );
        }),
    )
    .map(({ label }) => label);
}

export async function withCleanInstall({ isInstalled, uninstall }, launchAndCheck) {
  assert(!(await isInstalled()), `Refusing to overwrite an existing ${bundleId} installation`);
  await withCleanup(launchAndCheck, async () => {
    if (await isInstalled()) await uninstall();
  });
}

async function withCleanup(operation, cleanup) {
  let failure;
  try {
    await operation();
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try {
      await cleanup();
    } catch (cleanupError) {
      if (failure)
        throw new AggregateError([failure, cleanupError], "Smoke and cleanup both failed");
      throw cleanupError;
    }
  }
}

async function waitForScreen(probe, capture, name) {
  await withCleanup(async () => {
    let failure;
    for (let attempt = 0; attempt < 10; attempt++) {
      if (attempt) await sleep(2000);
      try {
        const missing = await probe();
        assert.deepEqual(missing, [], `Missing visible controls on ${name}`);
        return;
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }, capture);
}

function iosDevice(device, app, nitro) {
  const sim = (command, ...args) => run("xcrun", ["simctl", command, device, ...args], app);
  return {
    isInstalled: async () => /^\s*"?com\.example\.kitsmoke"?\s*=\s*\{/m.test(await sim("listapps")),
    uninstall: () => sim("uninstall", bundleId),
    install: async () => {
      await nitro("ios", "--device", device, "--release", "--build-only");
      const products = path.join(app, ".nitro/build/Build/Products/Release-iphonesimulator");
      const bundles = (await readdir(products)).filter((file) => file.endsWith(".app"));
      assert.equal(bundles.length, 1, "Expected one Release simulator app");
      const bundle = path.join(products, bundles[0]);
      const id = await run(
        "plutil",
        ["-extract", "CFBundleIdentifier", "raw", path.join(bundle, "Info.plist")],
        app,
      );
      assert.equal(id.trim(), bundleId, "Unexpected iOS bundle identifier");
      await sim("install", bundle);
    },
    check: async (prefix, landmarks) => {
      const session = `kit-smoke-${randomUUID()}`;
      const agent = (...args) =>
        run("agent-device", [...args, "--session", session, "--json"], app);
      await withCleanup(
        async () => {
          await agent(
            "prepare",
            "ios-runner",
            "--platform",
            "ios",
            "--udid",
            device,
            "--timeout",
            "180000",
          );
          await agent(
            "open",
            bundleId,
            "--platform",
            "ios",
            "--udid",
            device,
            "--no-post-gesture-stabilization",
            "--relaunch",
            "--launch-console",
            `${prefix}-launch.log`,
          );
          await waitForScreen(
            async () => {
              const snapshot = await agent("snapshot", "--observe-only");
              await writeFile(`${prefix}-ui.json`, snapshot);
              return inspectIOS(JSON.parse(snapshot).data, landmarks);
            },
            () => sim("io", "screenshot", `${prefix}.png`),
            prefix,
          );
        },
        async () => {
          // The enclosing uninstall also stops the app if open or close fails.
          await agent("close");
        },
      );
    },
  };
}

function androidDevice(serial, app, nitro) {
  const sdk =
    process.env.ANDROID_HOME ??
    process.env.ANDROID_SDK_ROOT ??
    path.join(os.homedir(), "Library/Android/sdk");
  const adb = path.join(sdk, "platform-tools", "adb");
  const shell = (...args) => run(adb, ["-s", serial, "shell", ...args], app);
  return {
    isInstalled: async () =>
      (await shell("pm", "list", "packages", "-u", "--user", "current", bundleId))
        .split(/\r?\n/)
        .includes(`package:${bundleId}`),
    uninstall: () => run(adb, ["-s", serial, "uninstall", bundleId], app),
    install: () => nitro("android", "--device", serial, "--release"),
    check: (prefix, landmarks) =>
      waitForScreen(
        async () => {
          const tree = await run(
            adb,
            ["-s", serial, "exec-out", "uiautomator", "dump", "/dev/tty"],
            app,
          );
          await writeFile(`${prefix}-ui.xml`, tree);
          const windows = await shell("dumpsys", "window");
          return inspectAndroid(windows, tree, landmarks);
        },
        async () => {
          const screenshot = await run(
            adb,
            ["-s", serial, "exec-out", "screencap", "-p"],
            app,
            "buffer",
          );
          await writeFile(`${prefix}.png`, screenshot);
        },
        prefix,
      ),
  };
}

async function main() {
  const options = parseOptions();
  const pkg = JSON.parse(await readFile(path.join(kit, "package.json"), "utf8"));
  const nitroUIVersion = pkg.peerDependencies["nitro-ui-renderer"];
  const glassVersion = pkg.peerDependencies["nitro-ui-glass"];
  const linksVersion = pkg.peerDependencies["nitro-links"];
  if (options.platform === "ios") await run("agent-device", ["--version"], root);
  const installationGuide = await readFile(
    path.join(root, "apps/site/content/docs/installation.mdx"),
    "utf8",
  );
  const screens = [
    {
      name: "installation",
      source: installationScreen(installationGuide),
      landmarks: [switchLandmark],
    },
    { name: "components", source: componentScreen, landmarks: componentLandmarks },
  ];
  await mkdir(options.work, { recursive: true });
  const scratch = await mkdtemp(path.join(options.work, "kit-smoke-"));
  const app = path.join(scratch, appName);
  const out = options.out ? path.resolve(options.out) : scratch;
  let passed = false;
  try {
    await mkdir(out, { recursive: true });
    console.log(`Kit ${pkg.version} in a new NitroUI ${nitroUIVersion} app at ${app}`);
    await run("npm", ["pack", "--pack-destination", scratch], kit);
    const archive = (await readdir(scratch)).find((file) => file.endsWith(".tgz"));
    assert(archive, "npm pack did not produce an archive");
    await run("bunx", [`create-nitro-ui@${nitroUIVersion}`, appName], scratch);
    await run("bun", ["add", path.join(scratch, archive), `nitro-ui-glass@${glassVersion}`, `nitro-links@${linksVersion}`], app);
    const nitro = (...args) => run("bun", ["run", "nitro-ui", ...args], app);
    await nitro("prepare");
    assert.match(await readFile(path.join(app, ".nitro/app/Package.swift"), "utf8"), /KitControls/);
    const android = JSON.parse(
      await readFile(path.join(app, ".nitro/android/packages.json"), "utf8"),
    );
    assert(
      android.modules.some((module) => module.androidLibrary === "KitControls"),
      "KitControls is not linked on Android",
    );

    for (const { name, source, landmarks } of screens) {
      console.log(`Checking the ${name} screen`);
      await writeFile(path.join(app, "src/App.tsx"), source);
      await run("bun", ["run", "typecheck"], app);
      if (options["build-only"]) {
        for (const platform of ["ios", "android"]) {
          const assets =
            platform === "ios"
              ? ["--asset-catalog", path.join(scratch, "Images.xcassets")]
              : ["--android-assets-dir", path.join(scratch, "android-assets")];
          await nitro(
            "bundle",
            "--release",
            "--platform",
            platform,
            "--output",
            path.join(scratch, `${platform}.hbc`),
            ...assets,
          );
        }
      } else {
        const device =
          options.platform === "ios"
            ? iosDevice(options.device, app, nitro)
            : androidDevice(options.device, app, nitro);
        const prefix = path.join(out, `${options.platform}-${name}`);
        await withCleanInstall(device, async () => {
          await device.install();
          await device.check(prefix, landmarks);
        });
        console.log(`Release rendered the expected controls: ${prefix}.png`);
      }
    }
    passed = true;
  } finally {
    if (options.keep || !passed) console.log(`Kept ${scratch}`);
    else await rm(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
