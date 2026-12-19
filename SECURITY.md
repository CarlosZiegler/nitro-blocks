# Security policy

## Reporting a concern

Use [GitHub private vulnerability reporting](https://github.com/CarlosZiegler/nitro-blocks/security/advisories/new) for this repository. If the form is unavailable, open an issue asking @CarlosZiegler for a private contact channel. Keep technical details, credentials and affected user data out of public issues and pull requests.

In the private report, include the affected version or commit, platform, impact and minimal steps to reproduce. For a suspected release problem, include the package version, integrity value and provenance link.

## Supported versions

Security fixes target the latest stable release of `nitro-blocks`. Older releases, prereleases and the npm reservation placeholder receive no backports. If you copied a family with shadcn, review changes to its source as well as updating the installed kit.

## Release integrity

[Nitro Blocks 0.1.0](https://www.npmjs.com/package/nitro-blocks/v/0.1.0) was published through npm Trusted Publishing from `blocks-v0.1.0` with SLSA provenance. The owner still needs to reject the separate `0.0.0-reservation.0` stage on npmjs.com.

The owner creates an annotated `blocks-vX.Y.Z` tag on a reviewed commit. The [release workflow](.github/workflows/publish-kit.yml) verifies the tag, version and ancestry on `origin/main`. Its read-only build job generates bindings, typechecks and tests the kit. It accepts only stable versions that increase under SemVer when the package exists. After the owner approves the GitHub `npm-publish` environment, a separate job checks the tarball against the build's SHA-512 output and stages it with provenance via npm Trusted Publishing and GitHub OIDC. The owner checks the staged SHA-1 shasum and full SHA-512 integrity against CI before approving publication with npm 2FA. See the [release procedure](docs/RELEASING.md) for the approval steps. The optional native peer `nitro-blocks-foldable` goes through the same gates from `foldable-vX.Y.Z` tags and [its own workflow](.github/workflows/publish-foldable.yml). Check its provenance against `.github/workflows/publish-foldable.yml`.

In an npm project with the release installed and a lockfile, run `npm audit signatures` to [verify registry signatures and available attestations](https://docs.npmjs.com/verifying-registry-signatures/). Also check the version’s provenance on npmjs.com. Confirm the repository is `CarlosZiegler/nitro-blocks`, the workflow is `.github/workflows/publish-kit.yml` and the commit matches the release tag. A successful signature check alone does not establish that the expected provenance was present. Report missing or mismatched provenance before using the package.
