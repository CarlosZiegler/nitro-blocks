import { useEffect, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { View } from "nitro-ui-renderer";
import { useWindowLayout } from "nitro-blocks-foldable";
import {
  OtaUpdateBanner,
  OtaUpdateInfo,
  OtaUpdateProvider,
  OtaUpdateStatusRow,
  applyUpdateNow,
  useOtaUpdate,
  type OtaUpdateLabels,
} from "nitro-blocks-ota-ui";
import { otaUpdateLabelExamples } from "nitro-blocks-ota-ui/labels";
import { ListSection } from "nitro-blocks/list-row";
import { useTheme } from "nitro-blocks/theme";
import { ota } from "./ota";
import { deviceLocale } from "./device-locale";
import { appUpdatesTitles } from "./i18n";

const locale = deviceLocale();

/** The update prompt's labels in the device language. The title names the Settings row and screen. */
export const appUpdateLabels: OtaUpdateLabels = {
  ...otaUpdateLabelExamples[locale],
  title: appUpdatesTitles[locale],
};

// "Restart now" reloads the JavaScript runtime in this process and starts the staged bundle.
const restartNow = applyUpdateNow(ota);
// The prompt sits above the tab bar. A required update always uses the bottom edge.
const tabBarClearance = Platform.select({ ios: 64, android: 80 }) ?? 64;

/** Mounts the real update prompt over the app: check on launch and foreground, download, restart. */
export function AppUpdates({ children }: { children: ReactNode }) {
  const direction = useWindowLayout((window) => window.layoutDirection);
  return (
    <OtaUpdateProvider client={ota} labels={appUpdateLabels} direction={direction} onRestart={restartNow}>
      {children}
      <AutoDownload />
      <OtaUpdateBanner placement="bottom" offset={tabBarClearance} />
    </OtaUpdateProvider>
  );
}

/**
 * Downloads an available release once, so the prompt offers "Restart now" without a second tap.
 * Automatic downloads wait on metered networks and in Low Power Mode; the prompt then offers Download.
 */
function AutoDownload() {
  const { phase, update, download } = useOtaUpdate();
  const attempted = useRef<string | undefined>(undefined);
  const id = update?.updateId;
  useEffect(() => {
    if (phase !== "available" || !id || attempted.current === id) return;
    attempted.current = id;
    download({ source: "api", reason: "launch" });
  }, [download, id, phase]);
  return null;
}

/** The "App updates" row for the Settings list. It opens the update screen. */
export function AppUpdatesRow({ onPress }: { onPress(): void }) {
  return (
    <ListSection.Root>
      <OtaUpdateStatusRow onPress={onPress} agentId="app-updates" />
    </ListSection.Root>
  );
}

/** Status, check, download and restart actions, version and release notes. */
export function AppUpdatesScreen() {
  const { tokens } = useTheme();
  return (
    <View
      layout={{ flex: 1, paddingHorizontal: tokens.spacing.gutter, paddingTop: tokens.spacing.md }}
      style={{ background: tokens.colors.background }}
    >
      <OtaUpdateInfo />
    </View>
  );
}
