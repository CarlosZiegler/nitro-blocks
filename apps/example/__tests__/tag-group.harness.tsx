import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { processColor, registerView } from "nitro-ui-renderer";
import { AgentProvider, type Confirmation } from "nitro-blocks/agent";
import { Chip } from "nitro-blocks/chip";
import type { ActionSource } from "nitro-blocks/core";
import { TagGroup, tagGroupPrimitive } from "nitro-blocks/tag-group";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

it("mounts TagGroup, gates agent removal on removeConfirm, forwards styles.tag paint, and handles selection", async () => {
  const prompts: Confirmation[] = [];
  let approveConfirm = false;
  const registry = createTestRegistry((confirmation) => {
    prompts.push(confirmation);
    return {
      approved: Promise.resolve(approveConfirm),
      cancel() {},
    };
  });
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = tagGroupPrimitive.createApi();
  const sources: ActionSource[] = [];
  const removed: string[] = [];
  const semanticsNodes = new Map<string, NativeSemanticsView>();

  registerView("KitSemantics", ({ role, label }) => {
    const native = new NativeSemanticsView();
    if (role && label) semanticsNodes.set(`${role}:${label}`, native);
    return native;
  });

  const tagStyles = {
    tag: () => ({
      layout: { borderWidth: 2 },
      style: { background: "#112233", borderColor: "#445566" },
    }),
  };

  function Example({
    accept,
    disabled,
    withConfirm = false,
    agentId,
  }: {
    accept: boolean;
    disabled?: boolean;
    withConfirm?: boolean;
    agentId?: string;
  }) {
    const [selected, setSelected] = useState<readonly string[]>(["ios"]);
    const [tags, setTags] = useState([
      { value: "ios", label: "iOS" },
      { value: "android", label: "Android" },
      { value: "web", label: "Web" },
    ]);
    return (
      <AgentProvider registry={registry} route="catalog">
        <TagGroup.Root
          label="Platforms"
          selectionMode="multiple"
          value={selected}
          disabled={disabled}
          disabledKeys={["web"]}
          removeConfirm={
            withConfirm
              ? (item) => ({
                  message: `${item.label} entfernen?`,
                  approveLabel: "Entfernen",
                  cancelLabel: "Behalten",
                })
              : undefined
          }
          styles={tagStyles}
          api={api}
          agentId={agentId}
          onValueChange={(next, details) => {
            sources.push(details.source);
            if (accept) setSelected(next);
          }}
          onRemove={(key) => {
            removed.push(key);
            setTags((prev) => prev.filter((item) => item.value !== key));
          }}
        >
          {tags.map((tag) => (
            tag.value === "ios" ? (
              <TagGroup.Tag
                key={tag.value}
                value={tag.value}
                label={tag.label}
                removeLabel="Remove iOS"
                removeSlot={<Chip.Remove />}
              >
                <Chip.Label />
              </TagGroup.Tag>
            ) : (
              <TagGroup.Tag key={tag.value} value={tag.value} label={tag.label} />
            )
          ))}
        </TagGroup.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  try {
    const group = agent.query({ role: "group", name: "Platforms" })[0];
    if (!group) throw new Error("Missing mounted TagGroup");
    expect(group.value).toBe("ios");
    expect(group.options).toEqual([
      { key: "ios", name: "iOS" },
      { key: "android", name: "Android" },
    ]);

    // Finding 10: styles.tag paint reaches the rendered tag root.
    const iosNode = semanticsNodes.get("group:iOS");
    const iosToggle = semanticsNodes.get("button:iOS");
    const iosRemove = semanticsNodes.get("button:Remove iOS");
    if (!iosNode || !iosToggle || !iosRemove) throw new Error("Missing mounted iOS tag controls");
    expect(iosNode.backgroundColor).toBe(processColor("#112233"));
    expect(iosNode.borderColor).toBe(processColor("#445566"));
    expect(iosToggle.parent?.layoutNodePtr).toBe(iosNode.layoutNodePtr);
    expect(iosRemove.parent?.layoutNodePtr).toBe(iosNode.layoutNodePtr);

    // Finding 1: without removeConfirm, neither group nor per-tag chip exposes agent remove.
    expect(group.actions).toEqual([
      { name: "select", confirm: false },
      { name: "toggle", confirm: false },
    ]);
    const androidChip = agent
      .query({ role: "button", name: "Android" })
      .find((entry) => entry.name === "Android");
    const androidRemove = agent
      .query({ role: "button", name: "Remove Android" })
      .find((entry) => entry.name === "Remove Android");
    if (!androidChip || !androidRemove) throw new Error("Missing Android tag controls");
    expect(androidChip.actions).toEqual([{ name: "toggle", confirm: false }]);
    expect(androidRemove.actions).toEqual([]);
    expect(
      await agent.act({ steps: [{ ref: group.ref, action: "remove", args: "android" }] }),
    ).toEqual([{ status: "unavailable" }]);
    expect(await agent.act({ steps: [{ ref: androidRemove.ref, action: "remove" }] })).toEqual([
      { status: "unavailable" },
    ]);

    const toggleAndroid = [{ ref: group.ref, action: "toggle", args: "android" }];
    expect(await agent.act({ steps: toggleAndroid })).toEqual([{ status: "refused" }]);
    expect(agent.query({ role: "group", name: "Platforms" })[0]?.value).toBe("ios");

    expect(
      await agent.act({ steps: [{ ref: group.ref, action: "select", args: "web" }] }),
    ).toEqual([{ status: "disabled" }]);

    await mounted.rerender(<Example accept withConfirm />);
    expect(await agent.act({ steps: toggleAndroid })).toEqual([{ status: "accepted" }]);
    expect(agent.query({ role: "group", name: "Platforms" })[0]?.value).toBe("ios,android");

    // Finding 1: with removeConfirm, group, per-tag chip, and remove button all require confirmation.
    const confirmedGroup = agent.query({ role: "group", name: "Platforms" })[0];
    const confirmedChip = agent
      .query({ role: "button", name: "Android" })
      .find((entry) => entry.name === "Android");
    const confirmedRemove = agent
      .query({ role: "button", name: "Remove Android" })
      .find((entry) => entry.name === "Remove Android");
    if (!confirmedGroup || !confirmedChip || !confirmedRemove) {
      throw new Error("Missing confirmed controls");
    }
    expect(confirmedGroup.actions).toEqual([
      { name: "select", confirm: false },
      { name: "toggle", confirm: false },
      { name: "remove", confirm: true },
    ]);
    expect(confirmedChip.actions).toEqual([
      { name: "toggle", confirm: false },
      { name: "remove", confirm: true },
    ]);
    expect(confirmedRemove.actions).toEqual([{ name: "remove", confirm: true }]);

    expect(
      await agent.act({ steps: [{ ref: confirmedGroup.ref, action: "remove", args: "android" }] }),
    ).toEqual([{ status: "cancelled" }]);
    expect(removed).toEqual([]);
    expect(prompts.at(-1)).toEqual({
      message: "Android entfernen?",
      approveLabel: "Entfernen",
      cancelLabel: "Behalten",
    });

    approveConfirm = true;
    expect(await agent.act({ steps: [{ ref: confirmedRemove.ref, action: "remove" }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(removed).toEqual(["android"]);
    expect(prompts.at(-1)).toEqual({
      message: "Android entfernen?",
      approveLabel: "Entfernen",
      cancelLabel: "Behalten",
    });

    await mounted.rerender(<Example accept withConfirm disabled />);
    expect(await agent.act({ steps: [{ ref: group.ref, action: "toggle", args: "ios" }] })).toEqual(
      [{ status: "disabled" }],
    );
    expect(api.current?.toggle("ios")).toBe("disabled");

    await mounted.rerender(<Example accept withConfirm agentId="rebound" />);
    expect(await agent.act({ steps: toggleAndroid })).toEqual([{ status: "stale-ref" }]);

    expect(sources).toEqual(["agent", "agent"]);
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
  expect(api.current).toBeUndefined();
});

it("keeps TagGroup context and tag renders stable across unrelated parent updates", async () => {
  let tagStyleResolves = 0;
  const styles = {
    tag: () => {
      tagStyleResolves += 1;
      return {};
    },
  };

  function Parent({ unrelated }: { unrelated: number }) {
    void unrelated;
    return (
      <TagGroup.Root
        label="Stable"
        selectionMode="multiple"
        defaultValue={["ios"]}
        styles={styles}
      >
        <TagGroup.Tag value="ios" label="iOS" />
        <TagGroup.Tag value="android" label="Android" />
      </TagGroup.Root>
    );
  }

  const mounted = await render(<Parent unrelated={1} />);
  const initialCalls = tagStyleResolves;
  await mounted.rerender(<Parent unrelated={2} />);
  await mounted.rerender(<Parent unrelated={3} />);
  expect(tagStyleResolves).toBe(initialCalls);
  await mounted.unmount();
});
