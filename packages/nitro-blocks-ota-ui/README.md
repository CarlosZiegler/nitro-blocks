# nitro-blocks-ota-ui

MIT-licensed Nitro Blocks surfaces for signed JavaScript updates on iOS and Android. The package uses the app's `nitro-blocks-ota` client, Kit theme, and native navigation.

## Mount the provider

In this workspace, run `pnpm add 'nitro-blocks-ota-ui@workspace:*' 'nitro-blocks-ota@workspace:*' 'nitro-blocks@workspace:*'` in an app with `nitro-ui-renderer` and React. The native `nitro-blocks-ota` module in your binary must include `getConditions()`, foreground notifications, and the release details bridge. Prepare and rebuild the native app after integrating it.

```tsx
import type { ReactNode } from "react";
import { View } from "nitro-ui-renderer";
import { OtaUpdateBanner, OtaUpdateProvider, type OtaUpdateProviderProps } from "nitro-blocks-ota-ui";
import { otaUpdateLabelExamples } from "nitro-blocks-ota-ui/labels";

export function AppUpdates({
  children,
  onRestart,
}: {
  children: ReactNode;
  onRestart: OtaUpdateProviderProps["onRestart"];
}) {
  return (
    <OtaUpdateProvider labels={otaUpdateLabelExamples.en} onRestart={onRestart}>
      <View layout={{ flex: 1 }}>
        {children}
        <OtaUpdateBanner placement="top" />
      </View>
    </OtaUpdateProvider>
  );
}
```

Mount under the app's `ThemeProvider`. Supply `onRestart(update, details)` from your app's restart flow. To apply the staged update immediately, pass `applyUpdateNow(client)` with your `nitro-blocks-ota` client. It calls the native `applyNow()`, which reloads the JavaScript runtime in the same process and selects the update exactly as a cold start would, behind a short cross-fade. Otherwise the update starts on the next process start, and the callback can hand off to your platform's close-and-reopen flow. It should reject if the handoff fails. The provider waits up to `restartTimeoutMs` (10 seconds by default). If the update is still pending when the handler returns or times out, the provider restores `ready` and reports `deferred`. A timed-out handler may still finish in the background. Enable `markReadyOnMount` only if mounting this provider marks the completion of your JavaScript bootstrap. Otherwise call the client's `markReady(launchUpdateId)` at your bootstrap boundary.

## Behavior

- `useOtaUpdate()` exposes `phase`, native `status`, the verified `update`, optional progress and restriction, and `check`, `download`, `restart`, and `dismiss`. Commands return `accepted` or `refused` immediately. Observe terminal states or `onEvent` for the outcome.
- The provider checks after mounting and on foreground, at most once per five minutes by default. A newer release can replace the prompt for a staged update. Change `checkIntervalMs` or disable either automatic trigger. Explicit checks bypass the timer, and downloads begin on demand. Metered connections defer automatic operations unless `allowMetered` is set. Low Power Mode defers checks and downloads unless `allowLowPower` is set. Android metering uses `android.permission.ACCESS_NETWORK_STATE` when the app declares it.
- `OtaUpdateBanner` uses Kit Toast presence animation and Reduce Motion. Mount it as an overlay sibling of your screen or navigator. Set `placement`, `offset` for extra chrome clearance, and `onDetails` to open release information. The primary action uses its own row. Release details and Later wrap onto separate lines when space is limited. The card scrolls when the text and actions exceed the available height. “Later” hides a regular prompt for that update in the current provider session. A restart handler that completes in the current runtime shows a short completion toast.
- `OtaUpdateStatusRow` opens release information from Settings with `onPress`. It also registers OTA actions when mounted under a Kit `AgentProvider`. Use `OtaUpdateAgent` or the banner's `agentId` when you have no status row.
- `OtaUpdateSheet` wraps the stack that owns the modal route. Pass `route={{ open, close }}` and an optional `api` from `sheetPrimitive.createApi()`. Register `OtaUpdateSheetContent` as the modal screen with `sheetRouteOptions({ variant: "full" })`. Open it through `api.current?.open()`. Use `OtaUpdateInfo` directly for a standalone screen.
- A signed `metadata.critical: true` keeps the prompt at the bottom so the header remains accessible. “Later” returns when an operation fails, is restricted, or defers a restart. A dismissed critical prompt returns on the next foreground. Set `enforceCritical={false}` for normal placement and dismissal.

Supply `OtaUpdateLabels` for your locale, including date, byte size and percent formatters. English, German, Brazilian Portuguese and French examples are available through `nitro-blocks-ota-ui/labels`. Set `direction="rtl"` on the provider when the host app reads right to left. The optional `rollback` labels identify a verified directive to return to a previous version. The optional `installed` label names the completion toast, which defaults to the up-to-date label.

The provider announces available and staged updates through the Kit accessibility service. It also announces manual check failures, restrictions and up-to-date results. The registry exposes `check`, `download`, `restart` and `dismiss` when applicable. Agent restarts request confirmation. `onEvent` carries the action, its source, reason and outcome.

## Publish release notes

```sh
pnpm exec nitro-ship update --platform ios --channel production --rollout 10 \
  --message "Search and navigation fixes" --changelog CHANGELOG.txt --dry-run
```

Use one entry per line in the UTF-8 changelog file, optionally prefixed with a bullet or number. To publish generated notes and the source commit hash, use `--changelog-from-git` in place of `--changelog`. Nitro Ship groups features, fixes, performance changes and breaking changes from commits that touch the app directory. A live publish starts from the last non-rollback release for the app, platform, channel and runtime fingerprint. It uses that release's publication time if its source commit is unavailable. A first publication and dry runs consider up to 20 recent non-merge commits. The dry run prints the local preview.

The publisher puts the store version, summary, groups and optional critical flag in signed manifest v1 metadata. The metadata budget is 8 KiB in UTF-8 and each changelog entry is capped at 300 Unicode code points. Git-generated entries redact token-like strings. Breaking changes, features, fixes and performance entries are added in that order while the metadata fits. An explicit file or message that exceeds the budget fails before upload.

The example app mounts the real provider with `applyUpdateNow`, a banner over its tabs and an **App updates** row on the Theme tab. Its **Updates** page uses a mock client. Launch the example with `exampleRoute=updates` and set `exampleScreen` to `details`, `progress`, `ready`, `error`, `rollback`, `status`, or `toast` to preview a particular surface. The demo has no network dependency.
