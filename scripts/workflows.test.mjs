import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { parse, parseAllDocuments } from "yaml";
import root from "../package.json" with { type: "json" };
import { checkReleaseVersion } from "../packages/nitro-blocks/scripts/check-kit-version.mjs";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const workflow = (file) => parse(read(".github/workflows/" + file));
const release = workflow("publish-kit.yml");
const ci = workflow("ci.yml");
// Every public package stages from its own workflow, tag prefix and archive name.
const releases = [
  { file: "publish-kit.yml", name: "nitro-blocks", tag: "blocks-v", artifact: "kit", versionArgs: "" },
  {
    file: "publish-foldable.yml",
    name: "nitro-blocks-foldable",
    tag: "foldable-v",
    artifact: "foldable",
    versionArgs: " packages/nitro-blocks-foldable/package.json",
  },
].map((entry) => ({ ...entry, workflow: workflow(entry.file) }));
const allowed = new Set([
  "actions/checkout",
  "actions/setup-node",
  "actions/upload-artifact",
  "actions/download-artifact",
  "oven-sh/setup-bun",
]);

test("release workflows, scripts and registry sources have a code owner", () => {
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

test("all workflow actions are allowlisted, SHA pinned and uncached", () => {
  for (const file of readdirSync(new URL("../.github/workflows/", import.meta.url))) {
    if (!/\.ya?ml$/.test(file)) continue;
    const source = read(".github/workflows/" + file);
    assert.doesNotMatch(source, /secrets|node_auth_token|npm_token|npm publish/i);
    for (const job of Object.values(workflow(file).jobs)) {
      assert.equal(job["runs-on"], "ubuntu-latest");
      assert.equal(job.uses, undefined);
      for (const { uses, run, with: inputs } of job.steps) {
        if (run) assert(!run.includes("${{"), "Use environment variables for workflow inputs");
        if (!uses) continue;
        const [action] = uses.split("@");
        assert(allowed.has(action), uses);
        assert.match(uses, /^[\w.-]+\/[\w.-]+@[a-f0-9]{40}$/);
        assert.match(
          source.split("\n").find((line) => line.includes(uses)),
          / # v\d+\.\d+\.\d+$/,
        );
        assert.equal(inputs?.cache, undefined);
        if (action === "actions/checkout") assert.equal(inputs["persist-credentials"], false);
        if (action === "actions/setup-node") {
          assert.equal(inputs["node-version"], "24");
          assert.equal(inputs["package-manager-cache"], false);
        }
        if (action === "oven-sh/setup-bun") assert.equal(inputs["no-cache"], true);
      }
    }
  }
});

test("toolchain digests match the pnpm lock and npm is verified before extraction", () => {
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
  const npm = release.jobs.stage.steps[1].run;
  assert.match(
    npm,
    /sha512=[0-9a-f]{128}\ncurl -fsS https:\/\/registry\.npmjs\.org\/npm\/-\/npm-11\.21\.3\.tgz/,
  );
  assert.match(npm, /sha512sum -c -[\s\S]+tar -xzf npm\.tgz[\s\S]+npm-cli\.js[\s\S]+--version/);
  const all = ["build", "typecheck", "test"];
  for (const [job, name, tasks] of [
    ...releases.map((entry) => [entry.workflow.jobs.build, entry.name, all]),
    [ci.jobs.check, "nitro-blocks", all],
    // The kit build generates the foldable bindings in CI.
    [ci.jobs.check, "nitro-blocks-foldable", ["typecheck", "test"]],
  ]) {
    const commands = job.steps.map((step) => step.run);
    assert(commands.includes(npm));
    assert(commands.includes("bash scripts/setup-pnpm.sh"));
    for (const task of tasks) {
      assert(commands.includes(`pnpm --filter ${name} ${task}`), `${name} ${task}`);
    }
  }
  for (const { workflow } of releases) {
    assert.equal(workflow.jobs.stage.steps[1].run, npm);
  }
});

test("the release workflows and npm Trusted Publishing instructions agree", () => {
  const guide = read("docs/RELEASING.md");
  for (const { file, workflow } of releases) {
    assert.equal(workflow.jobs.build.if, "github.repository == 'CarlosZiegler/nitro-blocks'");
    for (const row of [
      "| Organization or user | `CarlosZiegler` |",
      "| Repository | `nitro-blocks` |",
      `| Workflow filename | \`${file}\` |`,
      "| Environment | `npm-publish` |",
    ]) {
      assert(guide.includes(row), row);
    }
  }
});

for (const { file, name, tag: prefix, artifact, versionArgs, workflow: release } of releases) {
  test(`${file}: only an annotated tag on main can build a checked archive without OIDC`, () => {
    const { on, permissions, jobs } = release;
    assert.deepEqual(on, { push: { tags: [`${prefix}*.*.*`] } });
    assert.deepEqual(permissions, {});
    assert.deepEqual(Object.keys(jobs), ["build", "stage"]);
    const { steps, outputs } = jobs.build;
    assert.equal(jobs.build.environment, undefined);
    assert.deepEqual(jobs.build.permissions, { contents: "read" });
    assert.match(steps[0].uses, /^actions\/checkout@/);
    assert.equal(steps[0].with["fetch-depth"], 0);
    const tag = steps[2].run;
    assert(tag.includes(`version=$(node -p "require('./packages/${name}/package.json').version")`));
    for (const line of [
      `test "$GITHUB_REF" = "refs/tags/${prefix}$version"`,
      'test "$(git cat-file -t "$GITHUB_REF")" = tag',
      'test "$(git rev-parse "$GITHUB_REF^{commit}")" = "$(git rev-parse HEAD)"',
      'test "$(git rev-parse "$GITHUB_SHA^{commit}")" = "$(git rev-parse HEAD)"',
      "git merge-base --is-ancestor HEAD refs/remotes/origin/main",
    ])
      assert(tag.includes(line));
    const installs = steps.filter(({ run }) => run?.includes("pnpm install"));
    assert.equal(installs.length, 1);
    assert.match(
      installs[0].run,
      /mv package.json .*\npnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks\.\.\. --filter nitro-blocks-foldable\.\.\.\n$/,
    );
    assert.equal(
      steps.at(-3).run,
      `node packages/nitro-blocks/scripts/check-kit-version.mjs${versionArgs}`,
    );
    const pack = steps.at(-2);
    assert.equal(pack.id, "pack");
    assert(pack.run.includes(`tarball="$dest/${name}-\${GITHUB_REF_NAME#${prefix}}.tgz"`));
    assert(pack.run.includes(`echo "$integrity" > "$dest/${artifact}.sha512"`));
    assert.equal(pack["working-directory"], `packages/${name}`);
    assert.match(
      pack.run,
      /npm pack --ignore-scripts --json .*\npnpm run pack:check "\$tarball" "\$report"/,
    );
    assert(pack.run.includes('echo "integrity=$integrity" >> "$GITHUB_OUTPUT"'));
    assert.equal(outputs.integrity, "${{ steps.pack.outputs.integrity }}");
    const upload = steps.at(-1);
    assert.match(upload.uses, /^actions\/upload-artifact@/);
    assert.equal(upload.with.name, artifact);
    assert.equal(upload.with["retention-days"], 7);
    assert.match(upload.with.path, new RegExp(`release/\\*\\.tgz\n.*release/${artifact}\\.sha512`));
  });

  test(`${file}: only stage gets OIDC and checks the downloaded bytes against the build output`, () => {
    const { stage } = release.jobs;
    assert.equal(stage.needs, "build");
    assert.equal(stage.environment, "npm-publish");
    assert.deepEqual(stage.permissions, { "id-token": "write" });
    assert.equal(stage.steps.length, 4);
    const [node, setup, download, publish] = stage.steps;
    assert.match(node.uses, /^actions\/setup-node@/);
    assert.doesNotMatch(setup.run, /install|pnpm|bun|checkout|workspace/i);
    assert.match(download.uses, /^actions\/download-artifact@/);
    assert.deepEqual(download.with, { name: artifact, path: "${{ runner.temp }}/release" });
    assert.equal(publish.shell, "bash");
    assert.equal(publish.env.EXPECTED, "${{ needs.build.outputs.integrity }}");
    assert.equal(publish.env.NPM_CONFIG_IGNORE_SCRIPTS, "true");
    assert.deepEqual(publish.run.trim().split("\n"), [
      "set -euo pipefail",
      `tarball="$RUNNER_TEMP/release/${name}-\${GITHUB_REF_NAME#${prefix}}.tgz"`,
      `test "$(cat "$RUNNER_TEMP/release/${artifact}.sha512")" = "$EXPECTED"`,
      'actual=$(openssl dgst -sha512 -binary "$tarball" | openssl base64 -A)',
      'test "sha512-$actual" = "$EXPECTED"',
      'npm stage publish "$tarball" --provenance --access public --ignore-scripts',
    ]);
  });
}

test("read-only PR checks test committed registry output before any rebuild", () => {
  const { on, permissions, jobs } = ci;
  assert.equal(on, "pull_request");
  assert.deepEqual(permissions, { contents: "read" });
  assert.deepEqual(Object.keys(jobs), ["check"]);
  assert.equal(jobs.check.permissions, undefined);
  assert.equal(jobs.check.environment, undefined);
  const commands = jobs.check.steps.map((step) => step.run);
  assert(commands.includes("pnpm install --frozen-lockfile --ignore-scripts"));
  assert(commands.includes("pnpm test:release"));
  assert(commands.includes("pnpm --filter component-registry test"));
  assert(commands.includes("pnpm --filter nitro-blocks-foldable pack:check"));
  assert.equal(commands.at(-1), "pnpm --filter nitro-blocks pack:check");
});

function npmView(value, status = 0, name = "nitro-blocks") {
  return (command, args) => {
    assert.equal(command, "npm");
    assert.deepEqual(args, ["view", name, "version", "--json"]);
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

test("other public packages check their own npm name", () => {
  const name = "nitro-blocks-foldable";
  checkReleaseVersion("0.1.0", npmView({ error: { code: "E404" } }, 1, name), name);
  checkReleaseVersion("0.1.0", npmView("0.0.0-stage", 0, name), name);
  assert.throws(
    () => checkReleaseVersion("0.1.0", npmView("0.1.0", 0, name), name),
    /must be greater/,
  );
});
