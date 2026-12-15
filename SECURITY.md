# Security policy

## Reporting a concern

Use [GitHub private vulnerability reporting](https://github.com/CarlosZiegler/nitro-ui-sdk/security/advisories/new) for this repository. If the form is unavailable, open an issue asking @CarlosZiegler for a private contact channel. Keep technical details, credentials and affected user data out of public issues and pull requests.

In the private report, include the affected version or commit, platform, impact and minimal steps to reproduce. For a suspected release problem, include the package version, integrity value and provenance link.

## Supported versions

During early access, report issues against the latest source on the default branch. Starting with `nitroui-kit@0.1.0`, security fixes target the latest stable kit release. Older releases, prereleases and the npm reservation placeholder receive no backports. If you copied a family with shadcn, review changes to its source as well as updating the installed kit.

## Release integrity

Before the first release, confirm that `CarlosZiegler/nitro-ui-sdk` is public. The repository must be public for [npm provenance](https://docs.npmjs.com/trusted-publishers/#automatic-provenance-generation), even with Trusted Publishing.

The owner tags a reviewed commit with `kit-vX.Y.Z` and approves the GitHub `npm-publish` environment. [The release job](.github/workflows/publish-kit.yml) checks the tag against the manifest, generates bindings, typechecks and tests the kit. It accepts only stable versions that increase under SemVer when the package exists. The job verifies one tarball and stages that same file with provenance via npm Trusted Publishing and GitHub OIDC. The owner checks the staged SHA-1 shasum and full SHA-512 integrity against CI before approving publication with npm 2FA. See the [release procedure](docs/RELEASING.md) for the name reservation and approval steps.

In an npm project with the release installed and a lockfile, run `npm audit signatures` to [verify registry signatures and available attestations](https://docs.npmjs.com/verifying-registry-signatures/). Also check the version's provenance on npmjs.com. Confirm the repository is `CarlosZiegler/nitro-ui-sdk`, the workflow is `publish-kit.yml` and the commit matches the release tag. A successful signature check alone does not establish that the expected provenance was present. Report missing or mismatched provenance before using the package.
