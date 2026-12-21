# Releasing nitro-blocks

Only the owner releases the unscoped package `nitro-blocks`, by hand, from their own machine. Nothing in this repository runs in CI/CD: there are no GitHub Actions workflows, and `scripts/workflows.test.mjs` fails if one is added. Agents and contributors never publish, stage or tag.

[Version 0.1.0](https://www.npmjs.com/package/nitro-blocks/v/0.1.0) was published on December 15, 2026 with the `latest` tag through GitHub Actions Trusted Publishing, so it has SLSA provenance for `CarlosZiegler/nitro-blocks`, `.github/workflows/publish-kit.yml` and `blocks-v0.1.0`. Later versions are published locally and **have no npm provenance**, because provenance needs a CI OIDC identity. They still carry the registry signature, which `npm audit signatures` checks.

The [distribution settings](../packages/registry/distribution.json) use `npmPublished: true` for the installation guide, family pages and registry E2E. The registry requests `nitro-blocks@^0.1.0`.

## Pending owner actions

Do these on the websites with 2FA. Agents do not do them.

1. In **npmjs.com → Staged Packages**, reject the `0.0.0-reservation.0` submission. Never approve it. The public `0.0.0-stage` placeholder is separate from the staged submission.
2. In **npmjs.com → Packages → nitro-blocks → Settings → Trusted publishing**, remove the GitHub Actions entry for `publish-kit.yml`. If `nitro-blocks-foldable` has a Trusted publishing entry for `publish-foldable.yml`, remove it too. Those workflows no longer exist.
3. Under **Publishing access** for each package, keep **Require two-factor authentication and disallow tokens**. Check that no other publisher or maintainer is listed.
4. In GitHub **Settings → Environments**, delete the `npm-publish` environment.
5. In GitHub **Settings → Rules → Rulesets → protect-main**, remove the required status check `check`. The deleted CI workflow reported it, so every PR into `main` now waits for it and shows as blocked. Keep the ruleset's other rules.
6. Optional: in GitHub **Settings → Actions → General**, choose **Disable actions**. Keep or adjust the tag ruleset that protects `blocks-v*.*.*` and `foldable-v*.*.*`.

## Checks before a PR or merge

Run the local gate from the repository root with the [repository prerequisites](../README.md#develop):

```sh
pnpm release:check
```

It runs every check the removed CI workflow ran: `pnpm test:release`, `pnpm --filter component-registry test`, `build`, `typecheck` and `test` for `nitro-blocks` and `nitro-blocks-foldable`, and `pnpm pack:check`. `pack:check` packs both packages and prints each file list, compressed size (maximum 2 MiB for the kit), SHA-1 shasum and full SHA-512 integrity. Review any change to the allowlist or budget. Before a release, also run `pnpm check:all`.

## Release a version

1. Bump the version in `packages/nitro-blocks/package.json` in a reviewed PR. The release must be a stable `X.Y.Z` above the current `latest` on npm; prereleases are not supported. Run `pnpm --filter component-registry build` and review the generated files. The registry derives its caret range from the manifest. Run `pnpm release:check` and `pnpm check:all`.
2. After merge, check out the merged commit of `main` in a clean clone or a fresh worktree, with the [repository prerequisites](../README.md#develop) and npm 11. Tag it and push only the tag.

   ```sh
   git fetch origin
   git switch --detach origin/main
   git status --short                 # must print nothing
   git rev-parse HEAD
   version=$(node -p "require('./packages/nitro-blocks/package.json').version")
   git tag -a "blocks-v$version" -m "Release nitro-blocks $version"
   git push origin "refs/tags/blocks-v$version"
   ```

3. On that tagged checkout, install, run the gate and check the version against npm.

   ```sh
   pnpm install --frozen-lockfile --ignore-scripts
   pnpm release:check
   node packages/nitro-blocks/scripts/check-kit-version.mjs
   ```

   `check-kit-version.mjs` requires a stable version strictly greater than `npm view nitro-blocks version`. Only a missing package (npm `E404`) skips the comparison.
4. Pack once and check that exact archive. `npm pack --ignore-scripts` uses the bindings that `pnpm release:check` just generated.

   ```sh
   dest=$(mktemp -d)
   (cd packages/nitro-blocks && npm pack --ignore-scripts --json --pack-destination "$dest" > "$dest/pack.json" && pnpm run pack:check "$dest/nitro-blocks-$version.tgz" "$dest/pack.json")
   ```

   Check the printed file list and size. Write down the `shasum (SHA-1)` and the full `integrity (SHA-512)`. You can recompute both over the file:

   ```sh
   node -e '
     const bytes = require("node:fs").readFileSync(process.argv[1])
     const { createHash } = require("node:crypto")
     console.log(createHash("sha1").update(bytes).digest("hex"))
     console.log("sha512-" + createHash("sha512").update(bytes).digest("base64"))
   ' "$dest/nitro-blocks-$version.tgz"
   ```

5. Publish that tarball yourself. npm asks for the 2FA one-time password, or pass it with `--otp`. Do not publish the directory, which would pack again.

   ```sh
   npm whoami
   npm publish "$dest/nitro-blocks-$version.tgz" --access public --ignore-scripts
   ```

6. Check `npm view "nitro-blocks@$version" dist.shasum dist.integrity` against the values from step 4 and confirm `npm view nitro-blocks dist-tags.latest` matches the release. In a clean npm project with the version installed and a lockfile, run `npm audit signatures`. Then delete `$dest`.
7. Run `pnpm --filter component-registry test:e2e` against the published package. Run `pnpm test:release` and `pnpm --filter site build` before updating the docs through the normal site process.

## nitro-blocks-foldable (in progress)

`nitro-blocks-foldable` is **in progress**. It is not published on npm and is not a promised part of the kit yet. Its API may change, and iOS comes first. `nitro-blocks` declares it as an optional peer `^0.1.0`, so `pnpm release:check` and `pnpm pack:check` check the foldable archive on every run, and the release path below stays ready.

The [distribution settings](../packages/registry/distribution.json) keep `foldable.npmPublished` false until the owner decides to release it and the first release is live and verified. Until then the [Foldables guide](https://nitroblocks.dev/docs/foldables/#install) installs an archive packed from a checkout. A reserved name or a staged package does not count. The [package README](../packages/nitro-blocks-foldable/README.md) is packed into the release, so it makes no npm claim: it sends readers to the guide for the current install command and shows the checkout install, which stays valid after the release.

### First release only: check the name

Check on npmjs.com who owns `nitro-blocks-foldable`. If nobody does, the first `npm publish` creates it. If the name was reserved through **Staged Packages** with `0.0.0-reservation.0`, never approve that stage; reject it with 2FA once `0.1.0` is live. After the first publish, set **Publishing access** to **Require two-factor authentication and disallow tokens**.

### Release a version

The flow matches the kit, with the foldable paths and the `foldable-v` tag prefix.

1. Bump `packages/nitro-blocks-foldable/package.json` in a reviewed PR (the first release stays at `0.1.0`). Keep it inside the kit's `^0.1.0` peer range or bump that range in the same PR. Run `pnpm release:check`.
2. After merge, on a clean checkout of `origin/main`, tag and push only the tag.

   ```sh
   version=$(node -p "require('./packages/nitro-blocks-foldable/package.json').version")
   git tag -a "foldable-v$version" -m "Release nitro-blocks-foldable $version"
   git push origin "refs/tags/foldable-v$version"
   ```

3. Run `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm release:check` and `node packages/nitro-blocks/scripts/check-kit-version.mjs packages/nitro-blocks-foldable/package.json`.
4. Pack once and check the archive. The release check already generated its bindings.

   ```sh
   dest=$(mktemp -d)
   (cd packages/nitro-blocks-foldable && npm pack --ignore-scripts --json --pack-destination "$dest" > "$dest/pack.json" && pnpm run pack:check "$dest/nitro-blocks-foldable-$version.tgz" "$dest/pack.json")
   ```

   Check the file list and size, and write down both hashes.
5. `npm publish "$dest/nitro-blocks-foldable-$version.tgz" --access public --ignore-scripts` and enter the 2FA one-time password.
6. Check `npm view "nitro-blocks-foldable@$version" dist.shasum dist.integrity` against step 4 and confirm `npm view nitro-blocks-foldable dist-tags.latest`. Run `npm audit signatures` in a clean npm project with the version installed.
7. Only after every check in step 6 passes, set `foldable.npmPublished` to `true` in [distribution.json](../packages/registry/distribution.json). Then update the release status in the Foldables guide and its translations, the [Nitro Blocks skill](../packages/nitro-blocks/skills/nitro-blocks/SKILL.md), the kit's `llms.txt` (generated from `packages/nitro-blocks/scripts/skill-reference.ts` by `pnpm --filter nitro-blocks skill:reference`), [SECURITY.md](../SECURITY.md) and this file. In the same change, replace the checkout install block in [the package README](../packages/nitro-blocks-foldable/README.md) with the Bun install from npm that the Foldables guide renders; `pnpm test:release` fails until the README and guide agree. The README packed for the release you just published stays correct, so the edit ships with the next version. Run `pnpm test:release` and `pnpm --filter site build`, and deploy the docs through the normal site process.
