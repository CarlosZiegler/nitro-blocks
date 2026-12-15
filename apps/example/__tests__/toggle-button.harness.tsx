import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import {
  ToggleButton,
  toggleButtonGroupPrimitive,
  toggleButtonPrimitive,
} from "nitro-blocks/toggle-button";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { capturePressables } from "./pressable-hosts";

it("toggles uncontrolled, reports a selected native state and settles agent changes", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("editor");
    const agent = createTestDriver(registry);
    const api = toggleButtonPrimitive.createApi();
    const changes: boolean[] = [];

    await render(
      <AgentProvider registry={registry} route="editor">
        <ToggleButton.Root
          label="Bold"
          icon="bold"
          iconOnly
          agentId="bold"
          api={api}
          onPressedChange={(pressed) => changes.push(pressed)}
        />
      </AgentProvider>,
    );
    const host = captured.last();
    expect(host.label).toBe("Bold");
    expect(host.selected).toBe(false);

    host.onPress?.(true);
    await waitFor(() => expect(host.selected).toBe(true));
    const entry = agent.query({ role: "button", name: "Bold" })[0];
    if (!entry) throw new Error("Missing mounted ToggleButton");
    expect(entry.state).toEqual({ disabled: false, selected: true });
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "toggle" }] })).toEqual([
      { status: "accepted" },
    ]);
    await waitFor(() => expect(host.selected).toBe(false));
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "setPressed", args: "yes" }] })).toEqual([
      { status: "invalid-arguments" },
    ]);
    expect(api.current?.setPressed(true)).toBe("accepted");
    await waitFor(() => expect(host.selected).toBe(true));
    expect(changes).toEqual([true, false, true]);
  } finally {
    captured.restore();
  }
});

it("keeps a controlled toggle until its owner accepts the change", async () => {
  const captured = capturePressables();
  try {
    const api = toggleButtonPrimitive.createApi();
    const requests: boolean[] = [];
    function Refusing() {
      return <ToggleButton.Root label="Mute" pressed={false} api={api} onPressedChange={(next) => requests.push(next)} />;
    }
    function Owner() {
      const [pressed, setPressed] = useState(false);
      return <ToggleButton.Root label="Mute" pressed={pressed} onPressedChange={setPressed} />;
    }

    const mounted = await render(<Refusing />);
    const refusing = captured.last();
    refusing.onPress?.(true);
    expect(requests).toEqual([true]);
    expect(api.current?.toggle()).toBe("requested");
    expect(refusing.selected).toBe(false);

    await mounted.rerender(<Owner />);
    const owned = captured.last();
    owned.onPress?.(true);
    await waitFor(() => expect(owned.selected).toBe(true));
    owned.onPress?.(true);
    await waitFor(() => expect(owned.selected).toBe(false));
  } finally {
    captured.restore();
  }
});

it("lets a group own its items' pressed state and change it through its controller", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("editor");
    const agent = createTestDriver(registry);
    const api = toggleButtonGroupPrimitive.createApi();
    const leftApi = toggleButtonPrimitive.createApi();
    const values: (readonly string[])[] = [];

    await render(
      <AgentProvider registry={registry} route="editor">
        <ToggleButton.Group
          label="Alignment"
          agentId="alignment"
          api={api}
          defaultValue={["left"]}
          disallowEmptySelection
          onValueChange={(value) => values.push(value)}
        >
          <ToggleButton.Root value="left" label="Align left" icon="text.alignleft" iconOnly api={leftApi} />
          <ToggleButton.Root value="center" label="Align center" icon="text.aligncenter" iconOnly />
          <ToggleButton.Root value="justify" label="Justify" icon="text.justify" iconOnly disabled />
        </ToggleButton.Group>
      </AgentProvider>,
    );
    const [left, center, justify] = captured.hosts.slice(-3);
    if (!left || !center || !justify) throw new Error("Missing native toggle hosts");
    expect(left.selected).toBe(true);
    expect(justify.disabled).toBe(true);

    expect(api.current?.select([])).toBe("refused");
    expect(api.current?.toggle("left")).toBe("refused");
    expect(leftApi.current?.toggle()).toBe("refused");
    expect(leftApi.current?.setPressed(false)).toBe("refused");
    const [leftEntry] = agent.query({ name: "Align left" });
    const [alignmentEntry] = agent.query({ name: "Alignment", role: "group" });
    if (!leftEntry || !alignmentEntry) throw new Error("Missing mounted selection actions");
    expect(await agent.act({ steps: [{ ref: leftEntry.ref, action: "toggle" }] })).toEqual([
      { status: "refused" },
    ]);
    expect(await agent.act({ steps: [{ ref: leftEntry.ref, action: "setPressed", args: false }] })).toEqual([
      { status: "refused" },
    ]);
    expect(await agent.act({ steps: [{ ref: alignmentEntry.ref, action: "toggle", args: "left" }] })).toEqual([
      { status: "refused" },
    ]);
    expect(left.selected).toBe(true);
    expect(values).toEqual([]);

    center.onPress?.(true);
    await waitFor(() => expect(center.selected).toBe(true));
    expect(left.selected).toBe(false);
    // Pressing the only pressed item keeps it: single selection never empties here.
    center.onPress?.(true);
    expect(center.selected).toBe(true);

    expect(api.current?.toggle("justify")).toBe("disabled");
    expect(api.current?.toggle("missing")).toBe("unavailable");
    expect(api.current?.select(["left", "center"])).toBe("refused");
    expect(api.current?.select(["left"])).toBe("accepted");
    await waitFor(() => expect(left.selected).toBe(true));

    const group = agent.query({ role: "group", name: "Alignment" })[0];
    if (!group) throw new Error("Missing mounted ToggleButton.Group");
    expect(group.value).toBe("left");
    expect(group.options).toEqual([
      { key: "left", name: "Align left" },
      { key: "center", name: "Align center" },
      { key: "justify", name: "Justify" },
    ]);
    expect(await agent.act({ steps: [{ ref: group.ref, action: "select", args: ["center"] }] })).toEqual([
      { status: "accepted" },
    ]);
    await waitFor(() => expect(center.selected).toBe(true));
    expect(values).toEqual([["center"], ["left"], ["center"]]);
  } finally {
    captured.restore();
  }
});

it("lays out items identically in a column across group variants", async () => {
  const captured = capturePressables();
  try {
    function example(variant: "default" | "outline" | "glass", glass: boolean) {
      return (
        <ThemeProvider scheme="light" glass={glass}>
          <ToggleButton.Group
            label="Alignment"
            variant={variant}
            layout={{ flexDirection: "column", gap: 7, width: 120, height: 140, justifyContent: "center", marginLeft: 10 }}
          >
            <ToggleButton.Root value="left" label="Align left" icon="text.alignleft" iconOnly />
            <ToggleButton.Root value="center" label="Align center" icon="text.aligncenter" iconOnly />
          </ToggleButton.Group>
        </ThemeProvider>
      );
    }

    function frames() {
      const [left, center] = captured.hosts.slice(-2);
      if (!left || !center) throw new Error("Missing native toggle hosts");
      return [left.getFrameInWindow(), center.getFrameInWindow()] as const;
    }

    const mounted = await render(example("default", true));
    const [first, second] = frames();
    expect(first.width).toBeGreaterThan(0);
    expect(second.x).toBeCloseTo(first.x);
    // The gap snaps to physical pixels, which is not a whole point at fractional densities.
    expect(second.y - first.y - first.height).toBeCloseTo(7, 0);
    await mounted.rerender(example("outline", true));
    expect(frames()).toEqual([first, second]);
    await mounted.rerender(example("glass", true));
    expect(frames()).toEqual([first, second]);
    await mounted.rerender(example("glass", false));
    expect(frames()).toEqual([first, second]);
  } finally {
    captured.restore();
  }
});

it("settles an empty-string selection distinctly from no selection", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("editor");
  const api = toggleButtonGroupPrimitive.createApi();
  const requests: (readonly string[])[] = [];

  function Owner({ accept }: { accept: boolean }) {
    const [value, setValue] = useState<readonly string[]>([]);
    return (
      <AgentProvider registry={registry} route="editor">
        <ToggleButton.Group
          label="Alignment"
          api={api}
          value={value}
          onValueChange={(next) => {
            requests.push(next);
            if (accept) setValue(next);
          }}
        >
          <ToggleButton.Root value="" label="Automatic" />
        </ToggleButton.Group>
      </AgentProvider>
    );
  }

  const mounted = await render(<Owner accept={false} />);
  const [group] = registry.query({ role: "group", name: "Alignment" });
  if (!group) throw new Error("Missing mounted ToggleButton.Group");
  const steps = [{ ref: group.ref, action: "select", args: [""] }];
  const selected = () => registry.query({ name: "Automatic" })[0]?.state?.selected;
  expect(api.current?.select([""])).toBe("requested");
  expect(await registry.act({ steps })).toEqual([{ status: "refused" }]);
  expect(selected()).toBe(false);
  await mounted.rerender(<Owner accept />);
  expect(await registry.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(selected()).toBe(true);
  expect(requests).toEqual([[""], [""], [""]]);
});
