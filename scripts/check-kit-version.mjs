import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import semver from "semver";
import pkg from "../packages/nitroui-kit/package.json" with { type: "json" };

export function checkReleaseVersion(version, run = spawnSync) {
  assert(
    typeof version === "string" && semver.valid(version) === version && !semver.prerelease(version),
    `Expected a stable X.Y.Z release, got ${version}`,
  );

  const result = run("npm", ["view", "nitroui-kit", "version", "--json"], { encoding: "utf8" });
  if (result.error) throw result.error;
  const latest = JSON.parse(result.stdout);
  if (result.status !== 0) {
    // Only a missing package has no published version to compare against.
    if (latest?.error?.code === "E404") return;
    throw new Error(`npm view nitroui-kit version failed: ${result.stderr}`);
  }
  assert(semver.valid(latest), "Invalid version returned by npm view");
  assert(semver.gt(version, latest), `Release ${version} must be greater than ${latest}`);
}

if (import.meta.main) checkReleaseVersion(pkg.version);
