# NitroObserve

NitroObserve is a bare Nitro module that records launch and OTA health events
natively, before JavaScript starts, plus crashes and JavaScript errors, and
uploads them in batches to Nitro Cloud. The wire format is the device envelope
(schema 2) in [nitro-blocks-cloud-contract](https://github.com/CarlosZiegler/nitro-blocks/blob/main/packages/nitro-blocks-cloud-contract/src/events.ts) and
[crashes.ts](https://github.com/CarlosZiegler/nitro-blocks/blob/main/packages/nitro-blocks-cloud-contract/src/crashes.ts).

## App integration

In a workspace app, run `pnpm add 'nitro-blocks-observe@workspace:*'` and then `bun run nitro-ui prepare`. Add
`nitro-observe.json` to the Release app resources (iOS bundle root, Android
`assets/`). Without a valid resource the module is disabled: it writes no
files and opens no connections. Debug iOS builds ignore the resource, like
NitroOTA.

```json
{
  "endpoint": "https://cloud.example.com",
  "ingestKey": "nik_…",
  "requireConsent": true
}
```

The endpoint must use HTTPS. `"testOnlyLoopback": true` also allows plain
HTTP to `127.0.0.1` on the iOS simulator and `10.0.2.2` on Android. Events go
to `POST {endpoint}/v1/ingest/events` with the `x-nitro-ingest-key` header.

Call the host hooks in this order. The example's
[AppDelegate](https://github.com/CarlosZiegler/nitro-blocks/blob/main/apps/example/ios/NitroUI/AppDelegate.swift) and
[MainActivity](https://github.com/CarlosZiegler/nitro-blocks/blob/main/apps/example/android/app/src/main/java/com/example/nitroui/MainActivity.kt)
show both platforms.

1. `NitroObserveRuntime.start(runtimeFingerprint:channel:)` (Android: with a
   `Context`) before bundle selection. It returns true on the first call in
   the process; register `NitroOtaRuntime.addNativeListener(NitroObserveRuntime.recordOtaNotice)`
   then.
2. `NitroObserveRuntime.bundleSelected(updateId:sha256:)` after
   `NitroOtaRuntime.selectReleaseBundle`, with `NitroOtaRuntime.launchUpdateId`
   and `launchBundleSha256`. This records `session_started`, plus a
   `launch_fallback` for each candidate that selection rejected or rolled back.
3. `NitroObserveRuntime.launchFailed(error:)` from the launcher's failure
   callback `releaseBundleDidFail(error:)`, after
   `NitroOtaRuntime.releaseBundleDidFail()`. It records `launch_failed` and,
   from the error's description, a `js_fatal` crash with the JavaScript stack,
   and writes the queue before returning. `launchFailed()` without an error
   records only `launch_failed`.

## Events and queue

NitroOTA notices map to `ota_offered`, `ota_staged`, `ota_executed`,
`ota_ready`, `ota_rejected` and `ota_rolled_back`. Details are mapped to the
contract's enum; free text is sent as `other`. Each process has a random
UUIDv7 session id. The install id is a random UUID stored by this module,
separate from NitroOTA's.

The queue lives in Application Support/NitroObserve (excluded from backup)
or `noBackupFilesDir/nitro-observe`. It keeps at most 1 MiB and seven days of
events. Over the cap it evicts the oldest event of the lowest priority:
offers and staging go first, then sessions, executions and readiness, then
failures, fallbacks, rejections and rollbacks.

Uploads run off the main thread, one request at a time, at most 50 events and
60 KiB per batch: a few seconds after bundle selection, when the app returns
to the foreground, ten seconds after new events and on `flush()`. A 2xx
response removes the batch and 400 drops it. 413 halves the batch. 401 and 403
wait thirty minutes. 429 honors Retry-After; 5xx and network errors back off
exponentially from five seconds to thirty minutes with jitter.

## Crashes

Crashes are `crash` events. Each one belongs to the session that crashed, so
it counts toward the app version, the build and the OTA update (or the
embedded bundle) that was running, even when an OTA rollback or an app update
happened before the report was sent. No signal handlers are installed, so
another crash reporter in the same app keeps working.

| Kind | iOS | Android |
| --- | --- | --- |
| `native_crash` | MetricKit `MXCrashDiagnostic`, next launch | `ApplicationExitInfo` crash and native crash (tombstone frames on API 31+), next launch; the JVM stack from a chained uncaught-exception hook |
| `anr` | | `ApplicationExitInfo` ANR, main-thread frames |
| `hang`, `cpu_exception`, `disk_exception` | MetricKit hang, CPU and disk-write diagnostics | |
| `low_memory` | | `ApplicationExitInfo` low-memory kill |
| `js_fatal` | launch failures, uncaught React render errors | same |
| `js_error` | errors caught by a boundary, timers, unhandled rejections, `captureError` | same |

`native_crash`, `js_fatal` and `anr` end the session; Nitro Cloud's
crash-free sessions and users count those. A session that already recorded a
`js_fatal` gets no second fatal from the operating system's report. The
Android uncaught-exception hook records the crash and always hands it to the
previous handler. ApplicationExitInfo needs Android 11 (API 30); MetricKit
does not deliver diagnostics on the iOS simulator.

JavaScript frames from Release bytecode carry a bytecode offset
(`address at main.hbc:1:772060`). Nitro Cloud resolves them to TypeScript
files, lines and functions with the source map that `nitro-ship` uploads for
each store build and each OTA update. Crash groups are keyed by the
symbolicated top in-app frames, without line numbers, so a group survives a
new release.

```ts
import { NitroObserve, captureError, installErrorHandler } from "nitro-blocks-observe";

const observe = new NitroObserve();
installErrorHandler(observe); // returns a function that removes it

try {
  risky();
} catch (error) {
  captureError(observe, error); // js_error; { fatal: true } for js_fatal
}
```

NitroUI handles errors thrown inside native callbacks (presses, gestures)
itself in Release builds, so those reach Nitro Cloud only through
`captureError`. Per session the device keeps one `js_fatal` and at most 25
distinct `js_error` events.

## Privacy

Nothing in a report identifies a person:

- The device context is the app id, platform, app version and build, the
  runtime fingerprint, the OTA channel, the OS major and minor version and the
  hardware model identifier (`iPhone16,2`, `Pixel 7a`). The device name,
  account, e-mail, locale, region, IP address and advertising id are never
  read. The install id is random per app and the Cloud stores only a salted
  hash of it.
- Frames carry binary and file base names and offsets, never device paths.
- Error messages are scrubbed on the device and again by the Cloud: e-mail
  addresses, URL query strings, secrets, UUIDs, home directories and runs of
  five or more digits are replaced, and messages are cut to 300 characters.
  Values thrown that are not `Error` objects are reduced to their type.
- Source maps uploaded by `nitro-ship` hold project-relative paths and no
  source code.

## Consent

With `requireConsent`, nothing is recorded until `setConsent(true)`. Without
it, the module collects until `setConsent(false)`. Withdrawing consent stops
collection, cancels pending and in-flight uploads, and deletes the local queue,
the recent-session list used for crash attribution and the install ID. A later grant starts with a new install ID. The choice is
stored on the device. Granting consent mid-session records the running session.

## JavaScript

```ts
import { NitroObserve } from "nitro-blocks-observe";

const observe = new NitroObserve();
observe.setConsent(true);
observe.getConsent(); // "granted" | "denied" | "unset"
observe.getSessionId();
observe.isEnabled();
await observe.flush(); // true when the queue is empty afterwards
observe.getQueueStats(); // { events, bytes }
observe.recordJsError(name, message, stack, fatal); // prefer captureError
```

## Tests

`pnpm --filter nitro-blocks-observe test` runs the JavaScript error-capture tests with
bun, the Swift tests with `swiftc` and the Kotlin tests with `kotlinc` on the
plain JVM. On Linux, the package test command runs the Kotlin suite. Both suites validate a sample envelope
against the contract with bun.
