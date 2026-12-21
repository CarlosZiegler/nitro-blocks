# NitroOTA

NitroOTA is a bare Nitro module for NitroUI Release apps built with Static
Hermes. It verifies signed publications and stores HBC in private,
backup-excluded storage. The next process selects a local bundle before
creating Hermes. The app always retains its embedded bundle.

## App integration

In a workspace app, run `pnpm add 'nitro-blocks-ota@workspace:*'` and then `bun run nitro-ui prepare`. Add
`nitro-ota.json` to the Release app resources. The example's
[build integration](https://github.com/CarlosZiegler/nitro-blocks/blob/main/apps/example/ota/README.md) shows the required
descriptor, channel, public key map and HTTPS base URL. The
[manifest protocol](spec/manifest-v1.md) defines the signed payload.

For signing, rollout and rollback commands, see [Ship a JavaScript update](https://nitroblocks.dev/docs/ota-updates/). For the optional native UI, see [nitro-blocks-ota-ui](https://github.com/CarlosZiegler/nitro-blocks/blob/main/packages/nitro-blocks-ota-ui/README.md).

Call `NitroOtaRuntime.selectReleaseBundle` from the Release selection hook.
NitroUI calls that hook for the launch and for each in-process runtime reload.
On iOS, pass the app delegate's reload to `NitroOtaRuntime.setRuntimeReloader`
so `applyNow()` can use it. Android finds the reload through `NitroActivity`.
Notify `firstScreenPresented` when the initial native root has been
presented, and `releaseBundleDidFail` from the launcher's fatal evaluation
or mount failure callback. The example implements these hooks on both
platforms. The module uses CryptoKit on iOS and Tink on Android API 26+.

Native code can follow OTA notices before JavaScript exists with
`NitroOtaRuntime.addNativeListener { type, updateId, detail in … }`. Register
it before bundle selection to see selection's rejections and rollbacks.
Failure details are stable codes such as `quarantined`, `network` or `other`.
After selection, `launchUpdateId` and `launchBundleSha256` describe the
running bundle; `runtimeFingerprint` and `channel` come from the resource.
[NitroObserve](https://github.com/CarlosZiegler/nitro-blocks/blob/main/packages/nitro-blocks-observe/README.md) uses this hook.

## JavaScript

```ts
import { NitroOta } from "nitro-blocks-ota";

const ota = new NitroOta();
const subscription = ota.addListener(event => console.log(event.type, event.updateId));
const status = ota.getStatus();
if (status.launchUpdateId) ota.markReady(status.launchUpdateId);
if (await ota.check()) await ota.downloadAndStage();
if (ota.getStatus().pendingUpdate) ota.applyNow(); // optional: start it without a cold start
ota.removeListener(subscription);
```

- `check()` returns the verified update ID, sequence and optional rollback
  target. It returns `undefined` for HTTP 204, a replay, or an unconfigured
  endpoint. Invalid responses and network errors reject the promise.
- `downloadAndStage()` uses the latest successful check. It streams one
  signed HBC (up to 32 MiB), verifies its size, digest and bytecode header,
  and commits it for the next process start. Rollback directives use a
  previously verified local target or the embedded bundle. A failed
  operation leaves the current selection and sequence intact.
- `getStatus()` reports the current process's OTA update ID, staged and
  healthy IDs, pending attempt and last staged sequence when available.
- `markReady(updateId)` acknowledges completed bootstrap for the selected
  update. It returns `true` once the app has also reported native
  presentation and the acknowledgement is durable. If it arrives before
  native presentation, confirmation can finish when presentation arrives.
- `applyNow()` starts the pending update or rollback in this process. It
  arms a fresh bundle selection and asks the NitroUI app delegate (iOS) or
  `NitroActivity` (Android) to reload the JavaScript runtime. The outgoing
  screen stays on top as a snapshot and fades out once the new root is
  presented. The selection is the cold-start selection: it counts a launch
  attempt, and the update stays pending until `markReady` and the new
  native root. A failure before readiness quarantines the update, and the
  next start uses the previous bundle. The function returns `false` without
  side effects when nothing is pending, a download is writing, or the host
  has no in-process reload. Downloads wait while a reload is armed. When it
  returns `true`, the calling runtime is replaced after the call returns,
  and listeners of that runtime receive no further events.
- `addListener` and `removeListener` manage subscriptions for check,
  stage, rejection and readiness events. The event also carries the
  affected update ID and a detail string when available.

The store is scoped by app ID, platform and channel. Runtime fingerprint
and trust are checked for every launch, including after a store binary
upgrade. A definite launch failure quarantines the candidate immediately.
Two launches without confirmation exhaust the retry budget. Quarantine
follows the bundle digest within its fingerprint. Blobs already admitted
can launch offline after their original manifest expires.

## Tests

`pnpm --filter nitro-blocks-ota test` verifies the fixture signatures with Node.
`pnpm --filter nitro-blocks-ota test:swift` runs the Swift verifier and launch store
tests. Android uses `:runtime:testReleaseUnitTest` from the example's Gradle
project. Set `NITRO_OTA_VECTOR_DIR` to an absolute path to run external vectors
against the same fixture public key. Each case file holds an envelope,
decoded manifest, verification context and expected verdict.
