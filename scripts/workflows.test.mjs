import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { parseAllDocuments } from "yaml";
import root from "../package.json" with { type: "json" };
import { checkReleaseVersion } from "../packages/nitro-blocks/scripts/check-kit-version.mjs";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

// The owner runs every check and release step locally. Nothing runs in GitHub Actions.
test("the repository has no GitHub Actions workflows", () => {
  const workflows = new URL("../.github/workflows/", import.meta.url);
  const files = existsSync(workflows) ? readdirSync(workflows, { recursive: true }) : [];
  assert.deepEqual(files, [], "Remove .github/workflows: checks and releases run locally");
});

test("release:check runs every check the removed CI ran", () => {
  const commands = root.scripts["release:check"].split(" && ");
  assert.deepEqual(commands, [
    "pnpm test:release",
    "pnpm --filter component-registry test",
    "pnpm --filter nitro-blocks build",
    "pnpm --filter nitro-blocks typecheck",
    "pnpm --filter nitro-blocks test",
    "pnpm --filter nitro-blocks-foldable build",
    "pnpm --filter nitro-blocks-foldable typecheck",
    "pnpm --filter nitro-blocks-foldable test",
    "pnpm pack:check",
  ]);
  assert(root.scripts["pack:check"].includes("pnpm --filter nitro-blocks pack:check"));
  assert(root.scripts["pack:check"].includes("pnpm --filter nitro-blocks-foldable pack:check"));
});

test("release scripts and registry sources have a code owner", () => {
  const rules = read(".github/CODEOWNERS")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  assert.deepEqual(rules.sort(), [
    "/.github/workflows/** @CarlosZiegler",
    "/packages/nitro-blocks-foldable/scripts/** @CarlosZiegler",
    "/packages/nitro-blocks/scripts/** @CarlosZiegler",
    "/packages/registry/** @CarlosZiegler",
    "/registry.json @CarlosZiegler",
    "/scripts/** @CarlosZiegler",
  ]);
});

test("the pinned pnpm digests match the lockfile", () => {
  const { packages } = parseAllDocuments(read("pnpm-lock.yaml"))[0].toJS();
  function digest(name) {
    const integrity = packages[name].resolution.integrity;
    assert.match(integrity, /^sha512-/);
    return Buffer.from(integrity.slice(7), "base64").toString("hex");
  }
  assert.equal(root.packageManager, "pnpm@12.15.0+sha512." + digest("pnpm@12.15.0"));
  const setup = read("scripts/setup-pnpm.sh");
  assert(setup.includes("sha512=" + digest("@pnpm/exe.linux-x64@12.15.0")));
  assert.match(setup, /sha512sum -c -[\s\S]+tar -xzf pnpm\.tgz/);
});

function npmView(value, status = 0, name = "nitro-blocks") {
  return (command, args) => {
    assert.equal(command, "npm");
    assert.deepEqual(args, ["view", name, "version", "--json"]);
    return { status, stdout: JSON.stringify(value) };
  };
}

test("only stable, strictly increasing kit versions can be published", () => {
  checkReleaseVersion("0.1.0", npmView("0.0.0-stage"));
  checkReleaseVersion("1.10.0", npmView("1.9.9"));
  for (const version of ["1.9.9", "1.10.0", "0.99.0"]) {
    assert.throws(() => checkReleaseVersion(version, npmView("1.10.0")), /must be greater/);
  }
  for (const version of ["2.0.0-rc.1", "1.0.0-beta", "01.2.3", "v2.0.0", "1.0", "1.0.0+build"]) {
    assert.throws(() => checkReleaseVersion(version, npmView("0.1.0")), /stable X.Y.Z/);
  }
});

test("only npm E404 allows a first release without a version comparison", () => {
  const missing = npmView({ error: { code: "E404" } }, 1);
  checkReleaseVersion("0.1.0", missing);
  assert.throws(() => checkReleaseVersion("0.1.0-beta", missing), /stable X.Y.Z/);
  const failed = npmView({ error: { code: "E500" } }, 1);
  assert.throws(() => checkReleaseVersion("0.1.0", failed), /npm view.*failed/);
  assert.throws(() => checkReleaseVersion("0.1.0", npmView("unknown")), /Invalid version/);
});

test("other public packages check their own npm name", () => {
  const name = "nitro-blocks-foldable";
  checkReleaseVersion("0.1.0", npmView({ error: { code: "E404" } }, 1, name), name);
  checkReleaseVersion("0.1.0", npmView("0.0.0-stage", 0, name), name);
  assert.throws(
    () => checkReleaseVersion("0.1.0", npmView("0.1.0", 0, name), name),
    /must be greater/,
  );
});
