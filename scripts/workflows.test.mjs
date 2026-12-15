import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import { checkReleaseVersion } from "./check-kit-version.mjs";

function workflow(name) {
  const source = readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8");
  const document = parse(source);
  assert.doesNotMatch(source, /secrets|node_auth_token|npm_token|npm publish/i);
  for (const job of Object.values(document.jobs)) {
    assert.equal(job["runs-on"], "ubuntu-latest");
    const actions = job.steps.filter((step) => step.uses);
    for (const { uses } of actions) {
      assert.match(uses, /^[\w.-]+\/[\w.-]+@[a-f0-9]{40}$/);
      assert.match(
        source.split("\n").find((line) => line.includes(uses)),
        / # v\d+\.\d+\.\d+$/,
      );
    }
    const checkout = actions.find(({ uses }) => uses.startsWith("actions/checkout@"));
    assert.equal(checkout.with["persist-credentials"], false);
    const node = actions.find(({ uses }) => uses.startsWith("actions/setup-node@"));
    assert.equal(node.with["node-version"], "24");
    const commands = job.steps.map((step) => step.run);
    assert(commands.includes("pnpm install --frozen-lockfile --ignore-scripts"));
    for (const command of ["build", "typecheck", "test"]) {
      assert(commands.includes(`pnpm --filter nitroui-kit ${command}`));
    }
  }
  return document;
}

test("only the protected tag job can stage a release", () => {
  const { on, permissions, jobs } = workflow("publish-kit");
  assert.deepEqual(on, { push: { tags: ["kit-v*.*.*"] } });
  assert.deepEqual(permissions, {});
  assert.deepEqual(Object.keys(jobs), ["publish"]);
  const { environment, permissions: grants, steps } = jobs.publish;
  assert.equal(environment, "npm-publish");
  assert.deepEqual(grants, { contents: "read", "id-token": "write" });
  assert(steps.some(({ run }) => run?.includes('test "$GITHUB_REF" = "refs/tags/kit-v$version"')));
  assert.equal(steps.filter(({ run }) => run?.includes("npm pack ")).length, 1);
  assert.equal(steps.filter(({ run }) => run?.includes("npm stage publish")).length, 1);
  assert.equal(steps.at(-2).run, "node scripts/check-kit-version.mjs");
  const stage = steps.at(-1);
  assert.equal(stage["working-directory"], "packages/nitroui-kit");
  assert.equal(stage.env.NPM_CONFIG_IGNORE_SCRIPTS, "true");
  assert.equal(stage.shell, "bash");
  assert.deepEqual(stage.run.trim().split("\n"), [
    'tarball="$RUNNER_TEMP/nitroui-kit-${GITHUB_REF_NAME#kit-v}.tgz"',
    'report="$RUNNER_TEMP/pack.json"',
    'npm pack --ignore-scripts --json --pack-destination "$RUNNER_TEMP" > "$report"',
    'pnpm run pack:check "$tarball" "$report"',
    'npm stage publish "$tarball" --provenance --access public',
  ]);
});

test("PR checks have read-only permissions and no release environment", () => {
  const { on, permissions, jobs } = workflow("ci");
  assert.equal(on, "pull_request");
  assert.deepEqual(permissions, { contents: "read" });
  assert.deepEqual(Object.keys(jobs), ["check"]);
  assert.equal(jobs.check.permissions, undefined);
  assert.equal(jobs.check.environment, undefined);
  assert.equal(jobs.check.steps.at(-1).run, "pnpm --filter nitroui-kit pack:check");
});

function npmView(value, status = 0) {
  return (command, args) => {
    assert.equal(command, "npm");
    assert.deepEqual(args, ["view", "nitroui-kit", "version", "--json"]);
    return { status, stdout: JSON.stringify(value) };
  };
}

test("only stable, strictly increasing kit versions can be staged", () => {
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
