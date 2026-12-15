import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { NavigationContainer } from "nitro-ui-navigation";
import type { OtaEvent, OtaUpdate } from "nitro-blocks-ota";
import { OtaUpdateBanner, OtaUpdateProvider, type OtaClient } from "nitro-blocks-ota-ui";
import { otaUpdateLabelExamples } from "nitro-blocks-ota-ui/labels";
import { AgentProvider } from "nitro-blocks/agent";
import { Button } from "nitro-blocks/button";
import { createTestRegistry } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import UpdatesDemo from "../src/demos/updates";
import { capturePressables } from "./pressable-hosts";

const labels = otaUpdateLabelExamples.en;

it("opens the OTA sheet and applies the mock update through the foreground registry", async () => {
  const registry = createTestRegistry(() => ({ approved: Promise.resolve(true), cancel() {} }));
  registry.setForeground("updates");
  await render(
    <ThemeProvider scheme="light">
      <AgentProvider route="updates" registry={registry}>
        <NavigationContainer>
          <UpdatesDemo />
        </NavigationContainer>
      </AgentProvider>
    </ThemeProvider>,
  );
  const status = () => registry.snapshot().find((entry) => entry.component === "OtaUpdate");
  await waitFor(() => expect(status()?.value).toBe(labels.states.available));
  expect(status()?.actions.map((action) => action.name)).toEqual(["download", "check", "dismiss"]);
  const row = registry.query({ name: labels.title, role: "button" })[0]!;
  expect(await registry.act({ steps: [{ ref: row.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() =>
    expect(registry.query({ role: "dialog", name: labels.details })).toHaveLength(1),
  );
  expect(registry.snapshot().some((entry) => entry.name.includes(labels.version))).toBe(true);
  expect(await registry.act({ steps: [{ ref: status()!.ref, action: "download" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => expect(status()?.value).toBe(labels.states.downloading));
  expect(status()?.state?.busy).toBe(true);
  await waitFor(
    () => expect(status()?.actions).toContainEqual({ name: "restart", confirm: true }),
    { timeout: 3500 },
  );
  expect(await registry.act({ steps: [{ ref: status()!.ref, action: "restart" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => expect(status()?.value).toBe(labels.states.upToDate));
});

it("keeps the critical update prompt in dark mode", async () => {
  const registry = createTestRegistry();
  registry.setForeground("updates");
  await render(
    <ThemeProvider scheme="dark">
      <AgentProvider route="updates" registry={registry}>
        <NavigationContainer>
          <UpdatesDemo />
        </NavigationContainer>
      </AgentProvider>
    </ThemeProvider>,
  );
  const [toggle] = registry.query({ role: "switch", name: "Require this update" });
  expect(await registry.act({ steps: [{ ref: toggle!.ref, action: "toggle" }] })).toEqual([
    { status: "accepted" },
  ]);
  const status = () => registry.snapshot().find((entry) => entry.component === "OtaUpdate");
  await waitFor(() => expect(status()?.value).toBe(labels.critical));
  expect(status()?.actions.map((action) => action.name)).toEqual(["download", "check"]);
  expect(registry.snapshot().some((entry) => entry.component === "Toast")).toBe(false);
});

it("wraps the OTA actions within a narrow prompt with long labels", async () => {
  const pressables = capturePressables();
  const longLabels = {
    ...labels,
    download: "Download the latest application update",
    details: "Read the full notes for this application release",
  };
  const client: OtaClient = {
    check: async () => ({ updateId: "available", sequence: 1 }),
    downloadAndStage: async () => undefined,
    getStatus: () => ({ enabled: true, sequence: 0 }),
    addListener: () => 0,
    removeListener() {},
  };
  let container: ViewRef | null = null;
  const frame = (label: string) =>
    pressables.hosts.findLast((host) => host.label === label)?.getFrameInWindow();
  try {
    await render(
      <ThemeProvider scheme="light" reducedMotion>
        <OtaUpdateProvider labels={longLabels} client={client} onRestart={() => {}}>
          <View ref={(view) => { container = view; }} layout={{ width: 320, flexGrow: 1 }}>
            <OtaUpdateBanner onDetails={() => {}} />
          </View>
        </OtaUpdateProvider>
      </ThemeProvider>,
    );
    await waitFor(() => {
      const bounds = container?.getFrameInWindow();
      const download = frame(longLabels.download);
      const details = frame(longLabels.details);
      const later = frame(longLabels.later);
      if (!bounds || !download || !details || !later) throw new Error("Update prompt is not laid out.");
      for (const action of [download, details, later]) {
        expect(action.x).toBeGreaterThan(bounds.x);
        expect(action.x + action.width).toBeLessThan(bounds.x + bounds.width);
        expect(action.height).toBeGreaterThanOrEqual(44);
      }
      expect(details.height).toBeGreaterThan(44);
      expect(details.y).toBeGreaterThan(download.y + download.height);
      expect(later.y).toBeGreaterThan(details.y + details.height);
    });
  } finally {
    pressables.restore();
  }
});

it("renders the restricted critical banner below header actions and restores it on foreground", async () => {
  const pressables = capturePressables();
  const registry = createTestRegistry();
  registry.setForeground("updates");
  let emit: ((event: OtaEvent) => void) | undefined;
  let finishCheck: ((update: OtaUpdate) => void) | undefined;
  let metered = false;
  let screen: ViewRef | null = null;
  let backPresses = 0;
  const client: OtaClient = {
    check: () =>
      new Promise((resolve) => {
        finishCheck = resolve;
      }),
    downloadAndStage: async () => undefined,
    getStatus: () => ({ enabled: true, sequence: 0 }),
    getConditions: () => ({ metered }),
    addListener(listener) {
      emit = listener;
      return 0;
    },
    removeListener() {
      emit = undefined;
    },
  };
  const status = () => registry.snapshot().find((entry) => entry.component === "OtaUpdate");
  const button = (label: string) => pressables.hosts.findLast((host) => host.label === label);
  const header = "Back to settings";
  try {
    await render(
      <ThemeProvider scheme="light">
        <AgentProvider route="updates" registry={registry}>
          <OtaUpdateProvider
            client={client}
            labels={labels}
            checkIntervalMs={0}
            onRestart={() => {}}
          >
            <View
              ref={(view) => {
                screen = view;
              }}
              layout={{ flex: 1 }}
            >
              <Button.Root
                label={header}
                onPress={() => {
                  backPresses++;
                }}
              />
              <OtaUpdateBanner placement="top" offset={24} agentId="banner" />
            </View>
          </OtaUpdateProvider>
        </AgentProvider>
      </ThemeProvider>,
    );
    await waitFor(() => {
      expect(status()?.value).toBe(labels.states.checking);
      expect(status()?.state?.busy).toBe(true);
    });
    finishCheck?.({ updateId: "required", sequence: 1, metadataJson: '{"critical":true}' });
    await waitFor(() => {
      expect(status()?.value).toBe(labels.critical);
      const actionFrame = button(labels.download)?.getFrameInWindow();
      const headerFrame = button(header)?.getFrameInWindow();
      const screenFrame = screen?.getFrameInWindow();
      expect(actionFrame?.y).toBeGreaterThan(headerFrame!.y + headerFrame!.height);
      expect(actionFrame!.y + actionFrame!.height).toBeLessThan(
        screenFrame!.y + screenFrame!.height - 24,
      );
    });
    expect(button(labels.later)).toBeUndefined();
    button(header)?.onPress?.(true);
    expect(backPresses).toBe(1);

    metered = true;
    emit?.({ type: "foreground" });
    await waitFor(() => expect(button(labels.later)?.onPress).toBeDefined());
    expect(status()?.actions.map((action) => action.name)).toContain("dismiss");
    button(labels.later)?.onPress?.(true);
    await waitFor(() =>
      expect(status()?.actions.map((action) => action.name)).not.toContain("dismiss"),
    );
    emit?.({ type: "foreground" });
    await waitFor(() =>
      expect(status()?.actions.map((action) => action.name)).toContain("dismiss"),
    );
  } finally {
    pressables.restore();
  }
});
