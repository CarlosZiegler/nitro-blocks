# Test it

Kit families draw through native hosts, so there are two places a test can run. Bun runs anything that doesn't mount a family. The NitroUI harness runs inside the app on a simulator and mounts the real thing. Decide per check:

| What you want to prove | Where it runs |
| --- | --- |
| A rule in app code: validation, formatting, a handler deciding from `details.source` | Bun |
| The `action` guards of a control you registered with `useAgentControl` | Bun, with `nitro-blocks/testing` |
| A screen's names, values, handlers and confirm prompts, through the registry | Harness ([agent-ready.md](agent-ready.md) has the test) |
| A custom control once mounted, or what a handler does to the screen | Harness |
| Glass and its opaque fallback, Dynamic Type, layout, VoiceOver order | Running the app, by hand |

Each family's controller, refusal paths and argument guards are covered by the kit's own suites. Spend your tests on the app's choices: which family, which name, which handler, which prompt.

## Bun: move the decision out of the component

A handler that decides something is easier to test as a plain function. `actionDetails(source)` from `nitro-blocks/core` builds the same `details` object a family passes (`src/core/action-details.ts`):

```ts
import { expect, test } from "bun:test";
import { actionDetails } from "nitro-blocks/core";

type Details = ReturnType<typeof actionDetails>;

export function acceptTransferAmount(amount: number, limit: number, details: Details) {
  if (details.source === "agent" && amount > limit) details.preventDefault();
  return !details.defaultPrevented;
}

test("an agent can't raise a transfer above the limit a person set", () => {
  expect(acceptTransferAmount(500, 200, actionDetails("agent"))).toBe(false);
  expect(acceptTransferAmount(150, 200, actionDetails("agent"))).toBe(true);
  expect(acceptTransferAmount(500, 200, actionDetails("user"))).toBe(true);
});
```

Import from `nitro-blocks/testing` rather than `nitro-blocks/agent` in Bun: the agent entry pulls in the native confirmation service, which has no host outside the app. `nitro-blocks/testing` (`src/testing/index.ts`) exports:

- `createTestRegistry(confirm?)`: a registry with no native dialog. `confirm` is called with `{ message, approveLabel, cancelLabel }` and returns `{ approved: Promise<boolean>, cancel() }`. Leave it out and every step on a confirmed action ends in `confirmation-required`.
- `createTestDriver(registry)`: the agent's side, `snapshot()`, `query(query)` and `act({ steps })`.

A registry hands out refs only for the route in front, so call `registry.setForeground(route)` before the first query.

## Harness: mount on iOS

Harness files live in the app as `__tests__/<name>.harness.tsx` and import `render`, `rerender` and `unmount` from [`nitro-ui-harness`](https://nitro-ui.com). Run them against a booted simulator; the trailing words select files by pattern:

```sh
bun run nitro-ui test --platform ios --device "$SIMULATOR_UDID" profile
```

The command builds the app first. Use the [iOS simulator prerequisites](../SKILL.md#run-on-an-ios-simulator) and set `SIMULATOR_UDID` to the target device ID.

Controllers can be exercised here as well. Make one with `switchPrimitive.createApi()`, pass it as `api`, and call `api.current?.toggle()`: an enabled, uncontrolled Switch without a veto returns `"accepted"`. After a `rerender` with `disabled`, it returns `"disabled"`. After `unmount`, `api.current` is `undefined`.

## Left for a person

The kit does not verify these, and neither can your tests. Name each one in the report as checked by hand or not checked:

- Glass on and off, Reduce Transparency on, light and dark.
- VoiceOver reading order, where focus lands after a sheet or dialog closes, and the largest Dynamic Type sizes, on a device.
- Anything on Android beyond compiling: TalkBack, touch interaction, device haptics.
