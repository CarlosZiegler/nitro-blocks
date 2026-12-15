# NitroOTA Release metadata

The iOS Xcode bundle phase and Android's Release asset pipeline write
`nitro-ota.json` into the native package. The iOS file is at the app bundle
root. The Android file is at `assets/nitro-ota.json`. `config.json` enables
the `production` channel against a placeholder deployment of
[the update server template](../../ota-server/README.md) and trusts no key, so
OTA stays off in Release builds until you configure it. Put your server and
public keys in `config.local.json` (git-ignored, same shape), which the build
reads instead when it exists. The private seed stays in the publisher's
Keychain. Debug builds never read this file.

`descriptor` is a flat v1 object. Its fingerprint is the lowercase SHA-256
of UTF-8 compact JSON with keys sorted in ascending lexicographic order and
no trailing newline. The HBC version comes from the actual output header.
The pinned bundler patch records the exact Static Hermes split ID on the last
line of the generated C file and returns that ID from
`bundleStaticApplication`, which uses the same split and compiles only HBC.
The bundler, runtime and renderer patches live in the root `patches/` folder,
are registered in `pnpm-workspace.yaml` and target NitroUI 0.6.1. Upstream
0.6.1 still has no Release bundle selection hook, so the runtime patch remains
the source of `releaseBundleURL(embeddedURL:)`, `resolveReleaseBundleFile()`
and `releaseBundleDidFail()`.
Run this function with the example app root as the working directory. Both
native Release builds use that directory because Rolldown includes
working-directory-relative inputs in its Static Hermes split.

`nativeModules` is sorted by name. Each entry contains a lowercase SHA-256
over the canonical JSON map of relative input paths to their digests.
The entries cover the SDK package manifests and Nitro version, discovered
modules, app native sources and project settings, and workspace patches.
The prepared module list includes ExampleSupport, NitroLinks, NitroGlass and KitControls.
App build and marketing numbers, ordinary TypeScript sources and checkout
paths are outside the fingerprint.

The packaged descriptor includes the entry path and embedded HBC digest and
size. `nitro-ship` uses the digest and size to verify the store artifact.
Device and Android Release builds also emit a flat descriptor at
`build/nitro-ota/<platform>.json` from the app root. The entry and HBC
metadata are outside the fingerprint.

`nativeAssets` lists the generated resource names used by the app HBC.
Publishers must check that every native resource required by an update is
present in the target artifact. Resource names and signing configuration
are recorded alongside the fingerprint so they can be checked independently.

## SDK upgrades need a new store build

The SDK version, the native modules, the workspace patches and the Static
Hermes framework id are all part of the runtime fingerprint. An SDK upgrade
changes it, so updates published after the upgrade target the new binaries
only. Installs of an older store build keep asking for their own fingerprint
and do not receive these updates. Ship a new store build to move installs to
the new fingerprint. To fix an older build, publish from a commit with the
same SDK and pass that build's recorded fingerprint explicitly:

```sh
pnpm exec nitro-ship update --platform ios --channel production --rollout 100 \
  --fingerprint <runtime fingerprint of the build> --dry-run   # drop --dry-run to publish
```

The fingerprint is in the build's registry record and in the `nitro-ota.json`
packaged in its binary. The publisher refuses the bytecode if its framework id
or Hermes bytecode version does not match that build.

## iOS simulator Release proof

Run from the repo root after installing workspace dependencies.

```sh
/bin/sh apps/example/ota/prove-ios.sh
```

The script uses a dedicated iOS 26.5 simulator, builds Release A, and registers
its bundled runtime descriptor and bytecode in a local test build record.
It temporarily changes the catalog title and uses `nitro-ship update` to
compile, sign and publish B to the Worker running in local Wrangler. The
update prompt downloads B on the next launch. The script taps **Restart now**
with [agent-device](https://www.npmjs.com/package/agent-device), then checks
B's title in the same process and its durable readiness. It publishes C
with a deliberate evaluation error before root registration and taps
**Restart now** again. C fails during the in-process reload, the process
ends and C is quarantined. With the Worker stopped, the next launch shows B
offline.

The Xcode build setting `NITRO_OTA_TEST_PORT` activates the fixture public
key and an HTTP loopback endpoint for this simulator Release build. Device
builds ignore the setting. The script restores the two modified sources and
removes its server, simulator and working files when it exits. The default
port is 28765 and can be overridden with `NITRO_OTA_PROOF_PORT`.

## Android emulator Release proof

On an Apple Silicon Mac, install the workspace dependencies and configure
an arm64 `Pixel_7a` AVD. Run from the repo root.

```sh
NITRO_OTA_PROOF_SHOTS=/path/to/screenshots apps/example/ota/prove-android.sh
```

The script boots a temporary copy of the Pixel_7a hardware profile with
fresh data and uses signed, non-debuggable arm64 Release APKs. The proof Gradle
options package the fixture public key and permit HTTP to the emulator's
host alias, `10.0.2.2`, for the local Worker on port 28765
(`NITRO_OTA_PROOF_PORT` overrides the port). Set `ANDROID_HOME` if the SDK
is outside the default macOS location.

The proof checks A's embedded screen, publishes and stages B using
`nitro-ship update`, taps **Restart now** at the text position read from a
screenshot, and verifies that B renders and signals readiness in the same
process. It stages C and reloads into it with **Restart now**. C fails before
root registration and enters quarantine. With the Worker stopped, the next
launch shows B. Rotation recreates the Activity in the same process and
still shows B. An in-place install of a higher-version APK with a
different native fingerprint rejects cached B and shows its own embedded
screen. Screenshots default to `build/nitro-ota/proof-android` under the
example app. The script restores the edited sources and build registry,
uninstalls the proof app and shuts down the AVD.
