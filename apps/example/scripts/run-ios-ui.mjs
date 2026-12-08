#!/usr/bin/env node
// Runs the XCUITest target NitroUIUITests (ios/NitroUIUITests) against a Release build of the
// example on an iOS simulator. Not part of check:all: it needs macOS, Xcode and a booted simulator.
//
//   pnpm --filter example test:ios-ui --device <simulator UDID> [--record <file.mov>] [--only <Class/test>]
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const { values } = parseArgs({
  options: {
    device: { type: "string" },
    record: { type: "string" },
    only: { type: "string", multiple: true },
    result: { type: "string" },
  },
});
if (!values.device) {
  console.error("Usage: test:ios-ui --device <booted simulator UDID> [--record <file.mov>] [--only <Class/test>]");
  process.exit(2);
}

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit" });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

// .nitro holds the generated Swift packages and xcconfig the Xcode project builds against.
if ((await run("pnpm", ["exec", "nitro-ui", "prepare"])) !== 0) process.exit(1);

const result = values.result ?? path.join(root, ".nitro/ui-tests", `NitroUIUITests-${Date.now()}.xcresult`);
await mkdir(path.dirname(result), { recursive: true });

let recorder;
if (values.record) {
  recorder = spawn("xcrun", ["simctl", "io", values.device, "recordVideo", "--force", path.resolve(values.record)], {
    stdio: "inherit",
  });
  await new Promise((resolve) => setTimeout(resolve, 1500));
}

const code = await run("xcodebuild", [
  "test",
  "-project", "ios/NitroUI.xcodeproj",
  "-scheme", "NitroUIUITests",
  "-destination", `platform=iOS Simulator,id=${values.device}`,
  "-derivedDataPath", ".nitro/build",
  "-resultBundlePath", result,
  "CODE_SIGNING_ALLOWED=NO",
  ...(values.only ?? []).map((test) => `-only-testing:NitroUIUITests/${test}`),
]);

if (recorder) {
  // recordVideo finishes writing the file on SIGINT.
  const stopped = new Promise((resolve) => recorder.on("exit", resolve));
  recorder.kill("SIGINT");
  await stopped;
}
console.log(`Result bundle: ${result}`);
process.exit(code);
