# Releasing nitro-blocks

Only the owner releases the unscoped package `nitro-blocks`. [Version 0.1.0](https://www.npmjs.com/package/nitro-blocks/v/0.1.0) was published on December 15, 2026 with the `latest` tag through GitHub Actions Trusted Publishing. Its SLSA provenance identifies `CarlosZiegler/nitro-blocks`, `.github/workflows/publish-kit.yml` and `blocks-v0.1.0`. Verify the installed release with `npm audit signatures` and check its provenance on npmjs.com as described in [SECURITY.md](../SECURITY.md#release-integrity).

The [distribution settings](../packages/registry/distribution.json) use `npmPublished: true` for the installation guide, family pages and registry E2E. The registry requests `nitro-blocks@^0.1.0`.

**Pending owner action.** Reject the `0.0.0-reservation.0` submission in **Staged Packages** on npmjs.com with 2FA. Never approve it. The public `0.0.0-stage` placeholder is separate from the staged submission.

## Prerequisites

Keep `CarlosZiegler/nitro-blocks` public for [npm provenance](https://docs.npmjs.com/trusted-publishers/#automatic-provenance-generation). The release workflow supports only stable `X.Y.Z` versions on `latest`. It rejects prereleases and requires a version strictly greater than `npm view nitro-blocks version` under SemVer. Only a missing package (npm `E404`) skips the comparison.

## Check both approval gates

1. In GitHub **Settings → Environments**, check that `npm-publish` requires owner review and restricts deployment to selected **tags** matching `blocks-v*.*.*`. Ensure the reviewer can approve the run if they also create the tag. Restrict creation, modification and deletion of release tags to authorized maintainers with an active tag ruleset targeting `blocks-v*.*.*`. Add no environment secrets.
2. When ready to release, open **npmjs.com → Packages → nitro-blocks → Settings → Trusted publishing**. Check the GitHub Actions configuration against these values.

   | Field | Value |
   | --- | --- |
   | Organization or user | `CarlosZiegler` |
   | Repository | `nitro-blocks` |
   | Workflow filename | `publish-kit.yml` |
   | Environment | `npm-publish` |
   | Allowed actions | Only `npm stage publish`. Leave direct publishing and dist-tag management disabled. |

3. Under **Publishing access**, choose **Require two-factor authentication and disallow tokens**, then save with **Update Package Settings**. Check for other publishers or maintainers that could bypass the intended review. The [npm Trusted Publishing guide](https://docs.npmjs.com/trusted-publishers/) gives a new configuration two days for its first successful publication. Complete both approvals within that window. Recreate an expired configuration.

## Release a version

1. Bump the version in `packages/nitro-blocks/package.json` in a reviewed PR. Run `pnpm --filter component-registry build` and review the generated files. The registry derives its caret range from the manifest. Run `pnpm check:all` with the [repository prerequisites](../README.md#develop). It includes `pnpm pack:check`, which prints the file list, compressed size (maximum 2 MiB), SHA-1 shasum and full SHA-512 integrity. Review any change to the allowlist or budget.
2. After merge, check out the reviewed commit in a clean tree. Verify the SHA and version, then create and push just its annotated tag.

   ```sh
   git status --short
   git rev-parse HEAD
   version=$(node -p "require('./packages/nitro-blocks/package.json').version")
   git tag -a "blocks-v$version" -m "Release nitro-blocks $version"
   git push origin "refs/tags/blocks-v$version"
   ```

3. In GitHub Actions, open **Stage nitro-blocks**. Verify the annotated tag, commit, workflow and `build` logs. The tag must match the package version and point to a commit on `origin/main`. The read-only job builds and tests the kit with its local foldable peer. It packs one archive, checks the manifest, bindings and contents, and matches the size and both hashes against the npm pack report. It uploads the archive and SHA-512 digest and exposes the verified digest as a job output.

   Both jobs run Node 24 and extract npm 11.21.3 only after checking the CLI tarball against the pinned SHA-512. The root `packageManager` pins the pnpm wrapper. CI and `build` use the Linux executable directly, with its own SHA-512 pin checked against the lockfile. The runner moves the root manifest aside before the filtered install to exclude root development tools.

   Select **Review deployments → npm-publish → Approve and deploy**. Only `stage` can request an OIDC token. On a fresh runner without a checkout, it compares both the downloaded digest and the computed SHA-512 against the build output before running [`npm stage publish "$tarball" --provenance --access public --ignore-scripts`](https://docs.npmjs.com/cli/v11/commands/npm-stage/).
4. Save the stage ID from the run and both full hashes from its `pack:check` log. **Before approving**, perform these checks.

   - In [**Staged Packages** on npmjs.com](https://docs.npmjs.com/staged-publishing/), match the stage ID, publisher, name, version and `latest` tag to the run.
   - Compare the review UI's **SHASUM** with the 40-character `shasum (SHA-1)` in CI.
   - Download that staged tarball and inspect its contents. An authenticated owner can also use `npm stage download <stage-id>`. Compute both hashes over the downloaded file, replacing the path below.

   ```sh
   node -e '
     const bytes = require("node:fs").readFileSync(process.argv[1])
     const { createHash } = require("node:crypto")
     console.log(createHash("sha1").update(bytes).digest("hex"))
     console.log("sha512-" + createHash("sha512").update(bytes).digest("base64"))
   ' ./downloaded.tgz
   ```

   Match the first line to both the UI and CI. Match the entire second line, including `sha512-` and any trailing `=`, to `integrity (SHA-512)` in CI. The abbreviated npm summary is insufficient. Stop if either check is unavailable. Reject any mismatch.

   Once both match, select the reviewed version alone, click **Approve**, and complete 2FA. An authenticated owner can also use `npm stage list nitro-blocks`, `npm stage view <stage-id>`, `npm stage approve <stage-id>` or `npm stage reject <stage-id>`. Use the website to avoid local CLI credentials.
5. Check `npm view "nitro-blocks@$version" dist.shasum dist.integrity dist.attestations` against the CI output and confirm `npm view nitro-blocks dist-tags.latest` matches the release. In a clean npm project with the version installed and a lockfile, run `npm audit signatures`. Check the provenance on npmjs.com for `CarlosZiegler/nitro-blocks`, `.github/workflows/publish-kit.yml` and the commit tagged `blocks-vX.Y.Z`.
6. Run `pnpm --filter component-registry test:e2e` against the published package. Run `pnpm test:release` and `pnpm --filter site build` before updating the docs through the normal site process.
