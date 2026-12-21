# Make it agent-ready

## How the registry sees a screen

The registry is a list of the controls that are mounted right now. Controls that call `useAgentControl` register under an `AgentProvider` and unregister on unmount. Check the family’s Agent API for read-only entries and controls that stay private. Three ideas decide what an agent can reach:

- **Route.** Every `AgentProvider` names a route. Only the route in the foreground hands out refs; controls on other routes stay registered but can't be addressed. The app moves the foreground with `registry.setForeground(route)`, and clears it with `setForeground(null)`.
- **Scope.** `AgentScope` nests an id around a region. A snapshot entry reports its innermost scope (or the route when there is none), and `query({ within })` filters by route or by any enclosing scope.
- **Presentation.** Presentations such as Dialog, Menu and Sheet wrap their content in `AgentPresentation`. While one is open it becomes the foreground and the route behind it is suspended. Content you present yourself needs the same wrapper.

An agent never taps. It reads the list with `snapshot()` or `query()`, then asks for actions with `act()`. Those actions are the ones the family's controller already has, and they reach your handlers with `details.source === "agent"`. The work on a screen is to make sure every control is in that list under a name a person would use, and that the app keeps the final say.

Source: `src/agent/index.ts` (provider, scope, presentation, `useAgentControl`) and `src/agent/registry.ts` (refs, queries, steps, redaction, confirmation).

## Mount the provider

Give each navigable screen its own route, and keep the foreground in step with navigation focus:

```tsx
import { useLayoutEffect, useState, type ReactNode } from "react";
import { AgentProvider, AgentScope, createAgentRegistry, type AgentRegistry } from "nitro-blocks/agent";

export function useAppRegistry(): AgentRegistry {
  const [registry] = useState(createAgentRegistry);
  return registry;
}

export function AgentRoute({
  registry,
  route,
  isFocused,
  children,
}: {
  registry: AgentRegistry;
  route: string;
  isFocused: boolean;
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    if (!isFocused) return;
    registry.setForeground(route);
    return () => registry.setForeground(null);
  }, [registry, route, isFocused]);

  return (
    <AgentProvider registry={registry} route={route}>
      <AgentScope id={`${route}.content`}>{children}</AgentScope>
    </AgentProvider>
  );
}
```

`createAgentRegistry()` asks for approval through the platform's native confirmation dialog. How the agent reaches the registry (an in-app assistant, a debug bridge) is up to the app: the kit has no transport of its own.

## Names

The entry's `name` is the family's `label`, the same string VoiceOver and TalkBack speak. Families named by a heading or an item use that instead, such as a Sheet's `title` or a tab's label. Write names for the person who hears them, from the string catalog.

`query({ name })` looks for the term anywhere in the name, ignoring case, and also inside option names. So two controls whose names share words can both match. Two ways to keep them apart:

- Give each a name that stands on its own: "Save draft" and "Send message" instead of "Save" and "Send".
- When a form really repeats itself, for example a Shipping and a Billing address that each have a "Street" field, wrap each block in its own `AgentScope` (`id="shipping"`, `id="billing"`) and query with `within`.

## Things the registry cannot see

- A renderer `View` with a press handler. Use the family for it (a Button, a ListRow, a PressableFeedback), or register your own control with `useAgentControl` as [custom-control.md](custom-control.md) shows.
- Logic placed in a gesture callback. Agent steps call `onValueChange` and `onPress`, never the touch handlers, so keep decisions in those two.

## The app's veto

Any handler can decline an agent's change: check `details.source` and call `details.preventDefault()`. A controlled family also declines when its owner renders the old value again. Either way the step reports `refused`.

## Gates for people, secrets and hidden regions

| You need | Do this | What the agent sees |
| --- | --- | --- |
| A person to approve delete, pay or send | Pass `confirm: { message, approveLabel, cancelLabel }`, localized | The action has `confirm: true`; a step waits for the native prompt |
| A `danger` or `danger-soft` Button, or a `danger` ListRow | Same `confirm` prop | Without it there is no `press` action at all |
| Chip or TagGroup removal | `removeConfirm` (a Chip also takes `confirm`) | Without it there is no `remove` action |
| A value the agent must not read | SecureField, or wrap the region in `<AgentScope id="…" secret>` | `value: "[redacted]"`, no text, range or options, `focus` as the only action; a secret scope also hides the name |
| A region the agent must not know about | `<AgentScope id="…" discoverable={false}>` | Nothing; its controls never register |

People are never asked to confirm their own taps.

## Recycled rows

A native list reuses cells. When a cell starts showing a different record, give families that support `agentId` a new one (the record's id works). The old ref then goes stale instead of acting on the wrong record.

## Reading the results

An entry in `snapshot()` carries `ref`, `component`, `role`, `name`, `scope`, `value`, `range`, `text`, `options`, `state` (`disabled`, `selected`, `checked`, `busy`) and `actions`, a list of `{ name, confirm }`. A disabled or busy control lists no actions. `query({ within, role, name, text })` returns the same entries, filtered; `text` also matches option keys and names.

Steps that pick an option (`select` and the like) want the option's `key`. The `options` array pairs every `key` with its spoken `name`.

`act({ steps })` runs the steps one by one and returns a result per step it tried. It stops after the first result that isn't `accepted`. Refs come from the latest snapshot or query; they change whenever the foreground changes.

| Status | When |
| --- | --- |
| `accepted` | The action ran, or the value was already the requested one. An async `onPress` counts once dispatched; the registry doesn't wait for it. |
| `requested` | A custom action handed the request on without settling it. |
| `refused` | A handler called `preventDefault()`, or the controlled owner kept its value. |
| `disabled` | The control is disabled or busy. |
| `unavailable` | The control has no such action, or it is withheld: a secret control, or a destructive one without `confirm`. |
| `stale-ref` | The control is gone, was rebound to another record, or its route is no longer in front. Read a new snapshot. |
| `invalid-step` | The request or a step isn't shaped like `{ ref, action, args }`. |
| `invalid-arguments` | `args` didn't pass the action's runtime check. |
| `confirmation-required` | The registry has no way to ask a person, or another prompt is already open. |
| `cancelled` | The person said no, or the prompt was dismissed. |
| `failed` | The action threw. |

Every family's actions and their arguments are documented in its README under Agent API; [families.md](families.md) lists them all.

## Test the screen through the registry

Each screen gets a harness test that drives it the way an agent would. It mounts real families, so it runs in the app on a simulator; [testing.md](testing.md) covers setup. This one targets `ProfileForm` from [build-screen.md](build-screen.md) and checks one concern per case:

```tsx
import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, type Confirmation } from "nitro-blocks/agent";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { ProfileForm, type ProfileLabels } from "../src/screens/ProfileForm";

const strings: ProfileLabels = {
  name: "Display name",
  notifications: "Push notifications",
  save: "Save profile",
  saving: "Saving profile",
  deleteAccount: "Delete account",
  deletePrompt: "Delete your account and all of its data?",
  deleteApprove: "Delete for good",
  cancel: "Keep account",
};

async function mountProfile(options: { lockNotifications?: boolean; approve?: () => boolean } = {}) {
  const prompts: Confirmation[] = [];
  const registry = createTestRegistry((prompt) => {
    prompts.push(prompt);
    return { approved: Promise.resolve(options.approve?.() ?? false), cancel() {} };
  });
  registry.setForeground("profile");
  const state = { name: "", notifications: false, deletions: 0 };

  function Host() {
    const [name, setName] = useState(state.name);
    const [notifications, setNotifications] = useState(state.notifications);
    state.name = name;
    state.notifications = notifications;
    return (
      <ProfileForm
        labels={strings}
        name={name}
        onNameChange={setName}
        notifications={notifications}
        onNotificationsChange={(on) => {
          if (!options.lockNotifications) setNotifications(on);
        }}
        save={async () => {}}
        deleteAccount={() => {
          state.deletions += 1;
        }}
      />
    );
  }

  await render(
    <AgentProvider registry={registry} route="profile">
      <Host />
    </AgentProvider>,
  );
  return { agent: createTestDriver(registry), state, prompts };
}

it("lists every control under the name a screen reader speaks", async () => {
  const { agent } = await mountProfile();
  const entries = agent.snapshot();
  expect(entries.filter((entry) => !entry.name)).toEqual([]);
  expect(entries.map(({ role, name }) => ({ role, name }))).toEqual(
    expect.arrayContaining([
      { role: "textbox", name: strings.name },
      { role: "switch", name: strings.notifications },
      { role: "button", name: strings.save },
      { role: "button", name: strings.deleteAccount },
    ]),
  );
});

it("routes agent edits through the owner's state", async () => {
  const { agent, state } = await mountProfile();
  const [field] = agent.query({ role: "textbox", name: strings.name });
  const [toggle] = agent.query({ role: "switch", name: strings.notifications });
  const steps = [
    { ref: field!.ref, action: "setValue", args: "Grace" },
    { ref: toggle!.ref, action: "toggle" },
  ];
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }, { status: "accepted" }]);
  expect(state).toMatchObject({ name: "Grace", notifications: true });
});

it("reports refused when the owner keeps its value", async () => {
  const { agent, state } = await mountProfile({ lockNotifications: true });
  const [toggle] = agent.query({ role: "switch", name: strings.notifications });
  expect(await agent.act({ steps: [{ ref: toggle!.ref, action: "toggle" }] })).toEqual([{ status: "refused" }]);
  expect(state.notifications).toBe(false);
});

it("holds account deletion until a person approves the prompt", async () => {
  let allow = false;
  const { agent, state, prompts } = await mountProfile({ approve: () => allow });
  const [remove] = agent.query({ role: "button", name: strings.deleteAccount });
  expect(remove!.actions).toEqual([{ name: "press", confirm: true }]);

  const press = { steps: [{ ref: remove!.ref, action: "press" }] };
  expect(await agent.act(press)).toEqual([{ status: "cancelled" }]);
  expect(state.deletions).toBe(0);
  expect(prompts[0]).toEqual({
    message: strings.deletePrompt,
    approveLabel: strings.deleteApprove,
    cancelLabel: strings.cancel,
  });

  allow = true;
  expect(await agent.act(press)).toEqual([{ status: "accepted" }]);
  expect(state.deletions).toBe(1);
});
```

Notes on the pattern:

- `createTestRegistry(confirm)` is the registry without the native dialog. Your `confirm` receives the localized prompt and returns `{ approved, cancel }`, so the test can both record the wording and decide the answer.
- Keep controlled values in React state inside the host, as above. The family settles an agent's change on the next render, which is also how a locked owner produces `refused`.
- The first case is the one that catches a control the registry can't see. Put every control the task mentions in its expected list, and add an `act` step per control in the second case, phrased as a person would ask.
- Print the snapshot once while you work (`console.log(JSON.stringify(agent.snapshot(), null, 2))`) and read it as the agent will: are the names clear on their own, and are the actions the ones you meant to offer?
