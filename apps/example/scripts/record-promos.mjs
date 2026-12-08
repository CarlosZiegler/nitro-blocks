#!/usr/bin/env node
// Run from a checkout with pnpm dependencies installed and a dedicated booted iOS simulator.
// node apps/example/scripts/record-promos.mjs --device <UDID> --raw <directory> [--only <take>] [--skip-build]
import { spawn } from "node:child_process";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { takes } from "./promo-takes.mjs";

const { values } = parseArgs({
  options: {
    device: { type: "string" },
    raw: { type: "string" },
    only: { type: "string", multiple: true },
    "skip-build": { type: "boolean" },
  },
});
if (!values.device || !values.raw) {
  throw new Error("Provide --device <simulator UDID> and --raw <new directory>.");
}
const selected = values.only
  ? values.only.map((name) => {
      const take = takes.find((candidate) => candidate.name === name);
      if (!take) throw new Error(`Unknown take: ${name}`);
      return take;
    })
  : takes;
if (new Set(selected.map(({ name }) => name)).size !== selected.length) {
  throw new Error("Specify each take only once.");
}

const app = fileURLToPath(new URL("../", import.meta.url));
const raw = path.resolve(values.raw);
const device = values.device;
const build = [
  "-project",
  "ios/NitroUI.xcodeproj",
  "-scheme",
  "NitroUIUITests",
  "-configuration",
  "Release",
  "-destination",
  `platform=iOS Simulator,id=${device}`,
  "-derivedDataPath",
  ".nitro/promo-build",
  "-parallel-testing-enabled",
  "NO",
  "CODE_SIGNING_ALLOWED=NO",
];

function start(command, args, options = {}) {
  const child = spawn(command, args, { cwd: app, stdio: "inherit", ...options });
  const result = new Promise((resolve) => {
    child.once("error", (error) => resolve({ error }));
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  return { child, result };
}

async function check(process, name) {
  const { code, signal, error } = await process.result;
  if (code !== 0) throw error ?? new Error(`${name} exited with ${code ?? signal}`);
}

function simctl(...args) {
  return start("xcrun", ["simctl", ...args]);
}

async function waitForFile(file, test, timeout) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (
      await access(file).then(
        () => true,
        () => false,
      )
    )
      return;
    if (test.child.exitCode !== null || test.child.signalCode !== null) {
      throw new Error(`XCUITest stopped before writing ${file}`);
    }
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${file}`);
}

function recording(file) {
  const recorder = start(
    "xcrun",
    ["simctl", "io", device, "recordVideo", "--codec", "h264", file],
    {
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  const started = new Promise((resolve, reject) => {
    let report = "";
    recorder.child.stderr.setEncoding("utf8").on("data", (chunk) => {
      process.stderr.write(chunk);
      report += chunk;
      if (report.includes("Recording started")) resolve();
    });
    recorder.result.then(() => reject(new Error(`Recording did not start: ${file}`)));
  });
  return { ...recorder, started };
}

await mkdir(path.dirname(raw), { recursive: true });
await mkdir(raw);
await writeFile(path.join(raw, "plan.json"), JSON.stringify(selected));
if (!values["skip-build"]) {
  await check(start("pnpm", ["exec", "nitro-ui", "prepare"]), "NitroUI prepare");
  await check(start("xcodebuild", ["build-for-testing", ...build]), "Release build");
}
await check(
  simctl(
    "status_bar",
    device,
    "override",
    "--time",
    "9:41",
    "--dataNetwork",
    "wifi",
    "--wifiMode",
    "active",
    "--wifiBars",
    "3",
    "--cellularMode",
    "active",
    "--cellularBars",
    "4",
    "--batteryState",
    "discharging",
    "--batteryLevel",
    "100",
  ),
  "status bar override",
);
await check(simctl("ui", device, "appearance", "dark"), "dark appearance");

const test = start(
  "xcodebuild",
  [
    "test-without-building",
    ...build,
    "-only-testing:NitroUIUITests/PromoRecordingUITests/testRecordPromos",
    "-resultBundlePath",
    path.join(raw, "capture.xcresult"),
  ],
  { env: { ...process.env, TEST_RUNNER_NITRO_PROMO_SESSION: raw } },
);

let recorder;
function stopChildren() {
  recorder?.child.kill("SIGINT");
  test.child.kill("SIGINT");
}
process.once("SIGINT", stopChildren);
process.once("SIGTERM", stopChildren);
try {
  for (const { name } of selected) {
    const file = (extension) => path.join(raw, `${name}.${extension}`);
    await waitForFile(file("ready"), test, 120_000);
    recorder = recording(file("mov"));
    await recorder.started;
    await writeFile(file("recording"), "");
    await waitForFile(file("done"), test, 90_000);
    recorder.child.kill("SIGINT");
    await check(recorder, `Recording ${name}`);
    recorder = undefined;
    await writeFile(file("saved"), "");
  }
  await check(test, "XCUITest capture");
} finally {
  stopChildren();
  process.removeListener("SIGINT", stopChildren);
  process.removeListener("SIGTERM", stopChildren);
}
