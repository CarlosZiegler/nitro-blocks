import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "nitro-ui-renderer";
import { createStackNavigator, type StackNavigationProp } from "nitro-ui-navigation";
import { useWindowLayout } from "nitro-blocks-foldable";
import type { OtaEvent, OtaStatus, OtaUpdate } from "nitro-blocks-ota";
import {
  OtaUpdateBanner,
  OtaUpdateProvider,
  OtaUpdateSheet,
  OtaUpdateSheetContent,
  OtaUpdateStatusRow,
  useOtaUpdate,
  type OtaClient,
} from "nitro-blocks-ota-ui";
import { otaUpdateLabelExamples } from "nitro-blocks-ota-ui/labels";
import { Button } from "nitro-blocks/button";
import { ListSection } from "nitro-blocks/list-row";
import { sheetPrimitive, sheetRouteOptions } from "nitro-blocks/sheet";
import { Switch } from "nitro-blocks/switch";
import { launch } from "../launch";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { deviceLocale } from "../device-locale";
import { updatesDemoStrings } from "../i18n";

const locale = deviceLocale();
const labels = otaUpdateLabelExamples[locale];
const t = updatesDemoStrings[locale];

export const updatesDemoEntry = {
  slug: "updates",
  title: labels.title,
  description: t.description,
};

type Routes = { Preview: undefined; ReleaseNotes: undefined };
const Stack = createStackNavigator<Routes>();
const sheetOptions = sheetRouteOptions({ variant: "full" });
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function mockClient(update: OtaUpdate): OtaClient & { apply(): Promise<void> } {
  const listeners = new Map<number, (event: OtaEvent) => void>();
  let next = 0;
  let staged = launch.screen === "ready" || launch.screen === "toast";
  let applied = false;
  let shouldFail = launch.screen === "error";
  return {
    async check() {
      await wait(180);
      return applied ? undefined : update;
    },
    async downloadAndStage() {
      if (shouldFail) {
        shouldFail = false;
        throw new Error("Simulated update download failure.");
      }
      for (let step = 1; step <= 20; step++) {
        await wait(95);
        for (const listener of listeners.values()) {
          listener({ type: "downloadProgress", updateId: update.updateId, progress: step / 20 });
        }
        if (launch.screen === "progress" && step === 8) await wait(60_000);
      }
      staged = true;
      return update;
    },
    getStatus(): OtaStatus {
      return {
        enabled: true,
        sequence: staged || applied ? update.sequence : 0,
        channel: update.channel,
        pendingUpdate: staged ? update : undefined,
        launchUpdateId: applied ? update.updateId : undefined,
      };
    },
    addListener(listener) {
      const id = ++next;
      listeners.set(id, listener);
      return id;
    },
    removeListener(id) {
      listeners.delete(id);
    },
    async apply() {
      await wait(400);
      staged = false;
      applied = true;
    },
  };
}

export default function UpdatesDemo() {
  const direction = useWindowLayout((window) => window.layoutDirection);
  const [critical, setCritical] = useState(false);
  const [revision, setRevision] = useState(1);
  const client = useMemo(
    () =>
      mockClient({
        updateId: `019abf6d-2f50-7000-8000-${String(revision).padStart(12, "0")}`,
        sequence: revision,
        rollbackTo: launch.screen === "rollback" ? "embedded" : undefined,
        channel: "preview",
        createdAt: "2026-12-03T10:00:00.000Z",
        size: launch.screen === "rollback" ? 0 : 2_400_000,
        metadataJson: JSON.stringify({
          version: "2.4.0",
          critical,
          message: t.message,
          changelog: { features: [t.feature], fixes: [t.fix], performance: [t.performance] },
        }),
      }),
    [critical, revision],
  );
  const navigation = useRef<StackNavigationProp<Routes> | undefined>(undefined);
  const [api] = useState(sheetPrimitive.createApi);
  const [route] = useState(() => ({
    open() {
      navigation.current?.navigate("ReleaseNotes");
    },
    close() {
      if (navigation.current?.getState().routes.at(-1)?.name === "ReleaseNotes")
        navigation.current.pop();
    },
  }));
  function showDetails() {
    api.current?.open();
  }

  return (
    <OtaUpdateProvider client={client} labels={labels} direction={direction} onRestart={() => client.apply()}>
      <OtaUpdateSheet route={route} api={api}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Preview">
            {({ navigation: current }) => (
              <Preview
                navigation={current}
                bind={(value) => {
                  navigation.current = value;
                }}
                critical={critical}
                setCritical={setCritical}
                reset={() => setRevision((value) => value + 1)}
                showDetails={showDetails}
              />
            )}
          </Stack.Screen>
          <Stack.Screen
            name="ReleaseNotes"
            options={sheetOptions}
            component={OtaUpdateSheetContent}
          />
        </Stack.Navigator>
      </OtaUpdateSheet>
    </OtaUpdateProvider>
  );
}

function Preview({
  navigation,
  bind,
  critical,
  setCritical,
  reset,
  showDetails,
}: {
  navigation: StackNavigationProp<Routes>;
  bind(navigation: StackNavigationProp<Routes> | undefined): void;
  critical: boolean;
  setCritical(value: boolean): void;
  reset(): void;
  showDetails(): void;
}) {
  const { phase, download, restart } = useOtaUpdate();
  const didOpen = useRef(false);
  useLayoutEffect(() => {
    bind(navigation);
    return () => bind(undefined);
  }, [bind, navigation]);
  useEffect(() => {
    // Let local QA open a stable sample state without using an OTA server.
    if (didOpen.current) return;
    if (phase === "ready" && launch.screen === "toast") {
      didOpen.current = true;
      restart();
    } else if (phase === "available") {
      switch (launch.screen) {
        case "details":
          didOpen.current = true;
          showDetails();
          break;
        case "progress":
        case "error":
          didOpen.current = true;
          download();
          break;
      }
    }
  }, [download, phase, restart, showDetails]);
  return (
    <View layout={{ flex: 1 }}>
      <DemoPage>
        <DemoSection title={t.example} description={t.exampleDescription}>
          <ListSection.Root>
            <OtaUpdateStatusRow onPress={showDetails} />
          </ListSection.Root>
        </DemoSection>
        <DemoSection title={t.simulation} description={t.simulationDescription}>
          <Switch.Root label={t.scenario} value={critical} onValueChange={setCritical} />
          <Button.Root
            label={t.reset}
            variant="secondary"
            layout={{ alignSelf: "flex-start" }}
            onPress={reset}
          />
        </DemoSection>
      </DemoPage>
      {launch.screen !== "status" && (
        <OtaUpdateBanner placement="bottom" offset={CONTROL_BAR_CLEARANCE} onDetails={showDetails} />
      )}
    </View>
  );
}
