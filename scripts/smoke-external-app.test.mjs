import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  inspectAndroid,
  inspectIOS,
  installationScreen,
  withCleanInstall,
} from "./smoke-external-app.mjs";

const script = fileURLToPath(new URL("./smoke-external-app.mjs", import.meta.url));
const bundleId = "com.example.kitsmoke";
const save = { label: "Save" };
const visitors = { label: "Visitors" };
const notifications = { label: "Notifications", switch: true };
const bounds = { width: 48, height: 48 };
const foreground = {
  appBundleId: bundleId,
  observation: { mode: "observe-only", appState: "runningForeground" },
};

test("the smoke command requires a device and the build check rejects device options", () => {
  for (const args of [
    [],
    ["--platform", "ios"],
    ["--device", "booted"],
    ["--build-only", "--platform", "android"],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage: smoke:external-app --platform/);
  }
});

test("uses the Switch example from the installation guide", async () => {
  const guide = await readFile(
    new URL("../apps/site/content/docs/installation.mdx", import.meta.url),
    "utf8",
  );
  const source = installationScreen(guide);
  assert.match(source, /<Switch\.Root label="Notifications" defaultValue>/);
  assert.match(source, /<Switch\.Label\s*\/>/);
  assert.match(source, /<Switch\.Control\s*\/>/);
  assert.throws(() => installationScreen("## An unrelated example"), /installation guide/);
});

test("iOS requires the expected visible controls in a foreground snapshot", () => {
  const chart = { label: "Visitors", rect: bounds };
  const button = { label: "Save", rect: bounds };
  assert.deepEqual(inspectIOS({ ...foreground, nodes: [chart, button] }, [save, visitors]), []);
  assert.deepEqual(
    inspectIOS({ ...foreground, nodes: [chart, { label: "Save" }] }, [save, visitors]),
    ["Save"],
  );
  assert.throws(() => inspectIOS({ nodes: [chart, button] }, [save, visitors]), /foreground/);
  assert.throws(
    () =>
      inspectIOS({ ...foreground, appBundleId: "com.other.app", nodes: [chart, button] }, [
        save,
        visitors,
      ]),
    /foreground/,
  );
});

test("iOS requires an on switch rather than a label with the same text", () => {
  const control = { type: "Switch", label: "Notifications", rect: bounds, value: "1" };
  assert.deepEqual(inspectIOS({ ...foreground, nodes: [control] }, [notifications]), []);
  assert.deepEqual(
    inspectIOS({ ...foreground, nodes: [{ ...control, type: "StaticText" }] }, [notifications]),
    ["Notifications"],
  );
  assert.deepEqual(
    inspectIOS({ ...foreground, nodes: [{ ...control, value: "0" }] }, [notifications]),
    ["Notifications"],
  );
});

test("Android checks window focus, node package, and the Switch class and state", () => {
  const focus = (id) => `  mCurrentFocus=Window{f586 u0 ${id}/.MainActivity}`;
  const tree = (owner, type, checked) =>
    `<node package="${owner}" content-desc="Notifications" class="${type}" checkable="true" checked="${checked}" bounds="[10,12][60,65]" />`;
  const correct = tree(bundleId, "android.widget.Switch", true);
  assert.deepEqual(inspectAndroid(focus(bundleId), correct, [notifications]), []);
  assert.throws(() => inspectAndroid(focus("com.other.app"), correct, [notifications]), /focused/);
  assert.deepEqual(
    inspectAndroid(focus(bundleId), tree("com.other.app", "android.widget.Switch", true), [
      notifications,
    ]),
    ["Notifications"],
  );
  assert.deepEqual(
    inspectAndroid(focus(bundleId), tree(bundleId, "android.widget.TextView", true), [
      notifications,
    ]),
    ["Notifications"],
  );
  assert.deepEqual(
    inspectAndroid(focus(bundleId), tree(bundleId, "android.widget.Switch", false), [
      notifications,
    ]),
    ["Notifications"],
  );
});

test("preserves a preexisting installation", async () => {
  await assert.rejects(
    withCleanInstall(
      {
        isInstalled: async () => true,
        uninstall: () => assert.fail("Uninstalled the existing app"),
      },
      () => assert.fail("Launched over the existing app"),
    ),
    /Refusing to overwrite/,
  );
});

test("uninstalls the test app after success and after a launch or capture failure", async () => {
  for (const fails of [false, true]) {
    let installed = false;
    const run = withCleanInstall(
      {
        isInstalled: async () => installed,
        uninstall: async () => {
          installed = false;
        },
      },
      async () => {
        installed = true;
        if (fails) throw new Error("Capture failed");
      },
    );
    if (fails) await assert.rejects(run, /Capture failed/);
    else await run;
    assert.equal(installed, false);
  }
});
