# Releasing nitro-blocks

Only the owner releases the unscoped package `nitro-blocks`. Its first release is **0.1.0**. The registry declares `nitro-blocks@^0.1.0` even during early access. The site directs users to a local archive. Keep `npmPublished` false until that version is live and verified. A reserved name or a staged package does not count.

## Prerequisites

Confirm that `CarlosZiegler/nitro-ui-sdk` is public before configuring the first release. The repository must be public for [npm provenance](https://docs.npmjs.com/trusted-publishers/#automatic-provenance-generation), even with Trusted Publishing and a public package.

The release workflow supports only stable `X.Y.Z` versions on `latest`. It rejects prereleases and requires a version strictly greater than `npm view nitro-blocks version` under SemVer. The reservation placeholder `0.0.0-stage` sorts below `0.1.0`. Only a missing package (npm `E404`) skips the comparison. If the name is new, reserve it below before configuring Trusted Publishing.

## Reserve a never-published name

[npm trust requires an existing package](https://docs.npmjs.com/cli/v11/commands/npm-trust/#prerequisites). The first real release can still use OIDC. [Staging a new package](https://docs.npmjs.com/staged-publishing/) creates a public `0.0.0-stage` placeholder while the submitted contents stay private.

Check the name and ownership on npmjs.com. If another account owns the name, stop and resolve ownership with npm. If the owner already controls the package, skip reservation. Enable account 2FA before proceeding.

**Authentication boundary.** npm documents no way to reserve a new name via OIDC before the package exists. A manual reservation requires an authenticated npm session, and [CLI login creates a credential](https://docs.npmjs.com/cli/v11/commands/npm-login/). Under a strict ban on even temporary local npm sessions, stop here and ask [npm Support](https://www.npmjs.com/support) about provisioning the name. Never create an automation token, put credentials in the repository or CI, or publish the kit manually.

If the owner permits a one-time interactive session for name reservation, use a trusted disposable environment outside the checkout with Node 24 and npm 11.15.0 or newer. Sign in interactively as the 2FA-enabled owner. Use an empty directory containing only this minimal manifest. The distinct prerelease version keeps `0.1.0` free.

```sh
mkdir nitro-blocks-reservation
cd nitro-blocks-reservation
printf '%s\n' '{"name":"nitro-blocks","version":"0.0.0-reservation.0","license":"MIT"}' > package.json
npm whoami
npm pack --dry-run --json --ignore-scripts
npm stage publish --access public --tag reservation --ignore-scripts
```

Verify the account and the one-file listing before submitting. Record the stage ID. **Never approve this reservation.** Confirm the placeholder and package settings are available. Sign out and discard the environment. Keep the reservation separate from the real release and reject it via npmjs.com with 2FA once `0.1.0` is live. This avoids depending on what happens to a placeholder if its only staged submission is rejected.

## Configure both approval gates

1. Merge the reviewed workflow into `CarlosZiegler/nitro-ui-sdk`. In GitHub **Settings → Environments**, create `npm-publish`. Add the owner as a required reviewer and restrict deployment to selected **tags** matching `blocks-v*.*.*`. Ensure the reviewer can approve the run if they also create the tag. Restrict creation, modification and deletion of release tags to authorized maintainers with an active tag ruleset targeting `blocks-v*.*.*`. Add no environment secrets.
2. When ready to release, open **npmjs.com → Packages → nitro-blocks → Settings → Trusted publishing**. Add GitHub Actions with the following exact values.

   | Field | Value |
   | --- | --- |
   | Organization or user | `CarlosZiegler` |
   | Repository | `nitro-ui-sdk` |
   | Workflow filename | `publish-kit.yml` |
   | Environment | `npm-publish` |
   | Allowed actions | Only `npm stage publish`. Leave direct publishing and dist-tag management disabled. |

3. Under **Publishing access**, choose **Require two-factor authentication and disallow tokens**, then save with **Update Package Settings**. Check for other publishers or maintainers that could bypass the intended review. The [npm Trusted Publishing guide](https://docs.npmjs.com/trusted-publishers/) gives a new configuration two days for its first successful publication. Complete both approvals within that window. Recreate an expired configuration.

## Release a version

1. For the first release, keep `packages/nitro-blocks/package.json` at `0.1.0`. For later releases, bump that manifest in a reviewed PR. Run `pnpm --filter component-registry build` and review the generated files. The registry derives its caret range from the manifest. Run `pnpm check:all` with the [repository prerequisites](../README.md#develop). It includes `pnpm pack:check`, which prints the file list, compressed size (maximum 2 MiB), SHA-1 shasum and full SHA-512 integrity. Review any change to the allowlist or budget.
2. After merge, check out the reviewed commit in a clean tree. Verify the SHA and version, then create and push just its annotated tag. The first tag is `blocks-v0.1.0`.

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
5. Check `npm view "nitro-blocks@$version" dist.shasum dist.integrity dist.attestations` against the CI output and verify the source commit on npmjs.com. In a clean npm consumer with the version installed, run `npm audit signatures` as described in [SECURITY.md](../SECURITY.md#release-integrity).
6. After verifying the first release, set only `npmPublished` to `true` in [distribution.json](../packages/registry/distribution.json). Run `pnpm --filter component-registry build`, review and commit the regenerated items, run `pnpm test:release` and `pnpm --filter site build`, then deploy the updated docs through the normal site process. The installation guide and every family page now use npm. The registry range stays the same.
