import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import semver from "semver";
import pkg from "../package.json" with { type: "json" };

export function checkReleaseVersion(version, run = spawnSync, name = pkg.name) {
  assert(
    typeof version === "string" && semver.valid(version) === version && !semver.prerelease(version),
    `Expected a stable X.Y.Z release, got ${version}`,
  );

  const result = run("npm", ["view", name, "version", "--json"], { encoding: "utf8" });
  if (result.error) throw result.error;
  const latest = JSON.parse(result.stdout);
  if (result.status !== 0) {
    // Only a missing package has no published version to compare against.
    if (latest?.error?.code === "E404") return;
    throw new Error(`npm view ${name} version failed: ${result.stderr}`);
  }
  assert(semver.valid(latest), "Invalid version returned by npm view");
  assert(semver.gt(version, latest), `Release ${version} must be greater than ${latest}`);
}

if (import.meta.main) {
  // Defaults to the kit. Other public packages pass their manifest path.
  const [manifest] = process.argv.slice(2);
  const target = manifest ? JSON.parse(readFileSync(manifest, "utf8")) : pkg;
  checkReleaseVersion(target.version, spawnSync, target.name);
}
