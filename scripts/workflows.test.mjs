import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";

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
    for (const command of ["build", "typecheck", "test", "pack:check"]) {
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
  assert.equal(steps.at(-2).run, "pnpm --filter nitroui-kit pack:check");
  const stage = steps.at(-1);
  assert.equal(stage["working-directory"], "packages/nitroui-kit");
  assert.equal(stage.env.NPM_CONFIG_IGNORE_SCRIPTS, "true");
  assert.equal(stage.run, "npm stage publish --provenance --access public");
});

test("PR checks have read-only permissions and no release environment", () => {
  const { on, permissions, jobs } = workflow("ci");
  assert.equal(on, "pull_request");
  assert.deepEqual(permissions, { contents: "read" });
  assert.deepEqual(Object.keys(jobs), ["check"]);
  assert.equal(jobs.check.permissions, undefined);
  assert.equal(jobs.check.environment, undefined);
});
