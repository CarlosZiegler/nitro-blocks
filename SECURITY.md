# Security policy

## Reporting a concern

Use [GitHub private vulnerability reporting](https://github.com/CarlosZiegler/nitro-blocks/security/advisories/new) for this repository. If the form is unavailable, open an issue asking @CarlosZiegler for a private contact channel. Keep technical details, credentials and affected user data out of public issues and pull requests.

In the private report, include the affected version or commit, platform, impact and minimal steps to reproduce. For a suspected release problem, include the package version and integrity value.

## Supported versions

Security fixes target the latest stable release of `nitro-blocks`. Older releases, prereleases and the npm reservation placeholder receive no backports. If you copied a family with shadcn, review changes to its source as well as updating the installed kit.

## Release integrity

Nothing in this repository runs in CI/CD. There are no GitHub Actions workflows; every check and release step runs locally.

[Nitro Blocks 0.1.0](https://www.npmjs.com/package/nitro-blocks/v/0.1.0) was published through npm Trusted Publishing from `blocks-v0.1.0` with SLSA provenance for `.github/workflows/publish-kit.yml`. Later releases are published by the owner from their own machine, with npm 2FA, and have no npm provenance.

The owner creates an annotated `blocks-vX.Y.Z` tag on a reviewed commit of `main`. On a clean checkout of that commit they run `pnpm release:check`, which builds, typechecks and tests the kit and packs it with `pack:check`. They check the version with `check-kit-version.mjs`, which accepts only stable versions that increase under SemVer, pack one archive, check its file list, size, SHA-1 shasum and SHA-512 integrity, and publish exactly that file. After publishing they compare `dist.shasum` and `dist.integrity` on npm with the local values. See the [release procedure](docs/RELEASING.md). The optional native peer `nitro-blocks-foldable` is in progress and not published on npm; its release path uses the same local steps with `foldable-vX.Y.Z` tags.

In an npm project with the release installed and a lockfile, run `npm audit signatures` to [verify registry signatures](https://docs.npmjs.com/verifying-registry-signatures/). For 0.1.0, also check the provenance on npmjs.com: the repository is `CarlosZiegler/nitro-blocks`, the workflow is `.github/workflows/publish-kit.yml` and the commit matches the release tag. Later versions have no provenance. Report a version whose integrity does not match the release tag before using it.
