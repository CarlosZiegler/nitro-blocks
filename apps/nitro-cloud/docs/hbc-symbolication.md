# Day-1 proof: can a Release HBC stack be symbolicated back to TypeScript?

Status on 2026-12-03, NitroUI 0.2.1, `nitro-hermes` 0.2.1 (hermesc from LLVH 8.0.0svn), example app on the iOS 26.5 simulator. No fix is part of this change; this records what the current toolchain does.

## Short answer

Not with the current toolchain. Release builds keep no JavaScript source map at any stage, so no tool can map a frame back to a TypeScript line after the fact. The compiler can emit the missing piece (an HBC offset map), and the bundler can emit the other one (Rolldown maps), but nothing stores them today and the static split does not compose them.

## How a Release bundle is made

1. Rolldown bundles the app (`nitro-ui-bundler` `splitStaticFramework`, `format: 'cjs'`, no `sourcemap`, no minification). The framework chunk goes to Static Hermes (native C); the app chunk is wrapped in a template string (`(function () { const framework = globalThis.__nitroUIFramework … })`) and written to a temporary `main.js`.
2. `hermesc -emit-binary -out main.hbc main.js` compiles it. For the **embedded** bundle there is no `-g` flag; for an **OTA** bundle `nitro-ship` passes `-O -g0`.
3. The temporary directory (with `main.js`) is deleted.

## What the compiler supports (measured)

A small three-function file compiled with this hermesc:

| Flags | HBC size | Debug info |
| --- | ---: | --- |
| none (embedded today) | 702 B | same as `-g1`: location info for backtraces |
| `-g0` (OTA today) | 516 B | none |
| `-g1` | 702 B | locations for backtraces |
| `-g2` | 739 B | locations for every instruction |

`-output-source-map` works at every level, including `-g0`, and writes a v3 map against the input `main.js` with `x_hermes_function_offsets` (per-function bytecode offsets). `-source-map=<file>` accepts an input map to compose. So the compiler side of the standard React Native Hermes flow ([debugging release builds](https://reactnative.dev/docs/debugging-release-builds)) is available.

## What a device stack contains

The raw stack captured on the simulator during the proof is in `shots/c-raw-stack.txt` next to the dashboard screenshots (OTA update C, compiled `-O -g0`, throws before `registerApp`). See "Simulator evidence" below.

- **Embedded bundle (`-g1` by default):** frames carry `main.js` line and column of the *wrapped Rolldown output*. Rolldown keeps `//#region <file>` comments in unminified output, so a person with the same `main.js` could find the source file, but `main.js` is deleted after the build and the wrapper shifts lines.
- **OTA bundle (`-g0`):** frames carry no location, only a function and bytecode offset (`address at …`). Without the `.hbc.map` from the same compilation those offsets cannot be resolved.

## What it takes (estimate: G, as the design says)

1. Emit `sourcemap: 'hidden'` from Rolldown in `splitStaticFramework` and keep the app chunk's map.
2. Build the app wrapper with a `MagicString`-style edit (or prepend-only lines) so the map can be shifted by the wrapper prefix.
3. Compile with `hermesc -output-source-map -source-map=<shifted app map>` for both embedded and OTA builds (OTA may keep `-g0`; the map does not need debug info in the HBC).
4. Store the map privately, keyed by the HBC SHA-256 (`embedded.sha256` in the build report, `launchAsset.sha256` in the manifest), with `buildId` or `updateId`, platform and compiler version. Nitro Cloud already records those digests; `debug_files` would be a new table plus an R2 prefix.
5. Symbolicate server-side only when the HBC digest of the session (`session_started.bundle.sha256`) matches the map; refuse otherwise ("map does not match").

Until then, Nitro Cloud attributes a failure to the exact bundle (`updateId`, HBC digest, build) and keeps the raw position. Dumping a dSYM or installing Sentry does not recover JavaScript lines, because the information is lost before the native toolchain runs.

## Simulator evidence

From one `apps/example/observe/prove-cloud-ios.sh` run on the iOS 26.5 simulator with the throw inserted before `registerApp(App)`. The failing bundle is OTA update C, HBC SHA-256 `45ebd43e0ad30faee158db7a80f7d1208f10bbebd09fed46c8b3c54087e87dbf`. The raw stack is captured by `xcrun simctl spawn … log show` and lives in `shots/c-raw-stack.txt`.

```
Fatal error: Could not start NitroUI: Nitro Cloud proof: C failed before root registration
Error: Nitro Cloud proof: C failed before root registration
  at anonymous (address at file:///…/NitroOTA/…/blobs/45ebd43e…hbc:1:772060)
  at anonymous (native)
  at init_src$5 (address at file:///…/NitroOTA/…/blobs/45ebd43e…hbc:1:567167)
  at ./app.js (…)
```

The frames resolve inside the HBC file (`:1:772060`, `:1:567167`), not against a JavaScript source. Nitro Cloud attributes the failure to update C through the bundle digest in `nitro-ota.json`, which is how `launch_failed` and the subsequent `ota_rolled_back` events in `shots/cloud-events.txt` land on C and clear the channel back to B. Recovering the TypeScript origin of these offsets needs the HBC source map described above.
