import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ImageFactory, ImageLoader } from "nitro-ui-renderer/hybrids";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Avatar, avatarPrimitive, type AvatarImageStatus } from "nitro-blocks/avatar";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";

it("exposes standalone avatars as read-only images, hides decorative avatars, and rebinds on sourceKey even with a stable agentId", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = avatarPrimitive.createApi();

  function example(name: string, sourceKey: string) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Avatar.Root agentId="row-avatar" name={name} sourceKey={sourceKey} size={64} api={api} />
        <Avatar.Root name="Hidden beside name" decorative size={32} />
      </AgentProvider>
    );
  }

  const mounted = await render(example("Amara Linden", "user-1"));
  const entries = agent.snapshot();
  expect(entries).toHaveLength(1);
  const first = entries[0];
  if (!first) throw new Error("Missing standalone Avatar");

  expect(first.component).toBe("Avatar");
  expect(first.role).toBe("image");
  expect(first.name).toBe("Amara Linden");
  expect(first.value).toBe("AL");
  expect(first.actions).toEqual([]);
  expect(api.current?.getState()).toMatchObject({ initials: "AL", status: "idle" });

  // Recycling / rebinding to a new person invalidates the old ref even when agentId stays stable.
  await mounted.rerender(example("Gemma Holt", "user-2"));
  const rebound = agent.query({ role: "image", name: "Gemma Holt" })[0];
  if (!rebound) throw new Error("Missing rebound Avatar");
  expect(rebound.ref).not.toBe(first.ref);
  expect(rebound.value).toBe("GH");

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

it("settles async ImageLoader status to loaded and error, and forwards source and cancellation details", async () => {
  const api = avatarPrimitive.createApi();
  const transitions: { status: AvatarImageStatus; source: ActionSource }[] = [];
  let blockManual = true;

  const successLoader = new ImageLoader(() =>
    ImageFactory.createBlankImageAsync(40, 40, true, { r: 0.2, g: 0.5, b: 0.85, a: 1 }),
  );
  const failingLoader = new ImageLoader(() => Promise.reject(new Error("404 Not Found")));

  function example(image: ImageLoader, sourceKey: string) {
    return (
      <Avatar.Root
        name="Kira Jensen"
        image={image}
        sourceKey={sourceKey}
        size={40}
        api={api}
        onStatusChange={(status, details) => {
          transitions.push({ status, source: details.source });
          if (details.source === "user" && blockManual) {
            details.preventDefault();
          }
        }}
      />
    );
  }

  const mounted = await render(example(successLoader, "photo-ok"));
  await waitFor(() => {
    expect(api.current?.getState().status).toBe("loaded");
  });
  expect(transitions).toEqual([{ status: "loaded", source: "api" }]);

  // Manual change passes source details and honors preventDefault().
  expect(api.current?.setStatus("error", "user")).toBe("refused");
  expect(api.current?.getState().status).toBe("loaded");

  blockManual = false;
  expect(api.current?.setStatus("error", "user")).toBe("accepted");
  expect(api.current?.getState().status).toBe("error");

  // Rebinding to a failing loader resets to loading and settles to error.
  await mounted.rerender(example(failingLoader, "photo-fail"));
  await waitFor(() => {
    expect(api.current?.getState().status).toBe("error");
  });
  expect(transitions.at(-1)).toEqual({ status: "error", source: "api" });

  await mounted.unmount();
});
