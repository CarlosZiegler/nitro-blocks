# PasscodeLock

PasscodeLock accepts masked passcode entry, supports create and confirm, and temporarily locks input after repeated failures.

## Usage

```tsx
import { PasscodeLock } from "nitro-blocks/passcode-lock";

import type { VerifyPasscode } from "nitro-blocks/passcode-lock";

export function Example({ verify }: { verify: VerifyPasscode }) {
  return <PasscodeLock.Root label="Unlock wallet" length={4} verify={verify} />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `PasscodeLock.Root` | Renders the default anatomy. |

## Props

### `PasscodeLock.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Localized accessible name. |
| `locale` | `string` | `en` | BCP 47 locale. |
| `labels` | `Partial` | — | Overrides for localized labels. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `mode` | `string` | `enter` | Selects unlock or create flow. |
| `length` | `number` | `6` | Number of digits from four to twelve. |
| `maxAttempts` | `number` | `5` | Number of failures before lockout. |
| `lockoutSeconds` | `number` | `30` | Local lockout duration in seconds. |
| `failedAttempts` | `number` | — | Controlled failed attempt count for the current lockout cycle. |
| `lockedUntil` | `number` | — | Controlled deadline in monotonic milliseconds on the current runtime's `performance.now()` clock. Use zero for no deadline. |
| `onAttemptFailed` | `function` | — | Receives `{ attempts, lockedUntil }` after a rejected passcode or confirmation mismatch. |
| `challengeId` | `string` | — | Change to start a new challenge. |
| `verify, save` | `VerifyPasscode` | — | Application callbacks for verification or creation. |
| `authenticateBiometrics` | `function` | — | Application callback for the platform biometric prompt. |
| `onBiometricResult` | `function` | — | Reports success, rejection, or unavailability after an active biometric prompt completes. |
| `onComplete` | `function` | — | Reports a completed challenge and acceptance reason. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `PasscodeLockStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { passcodeLockPrimitive } from "nitro-blocks/passcode-lock";

const api = passcodeLockPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `clear` | `clear()` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| — | — | Passcode entry is redacted and has no agent actions. |

## Accessibility

Screen readers hear the number of filled slots and lockout status.

## Platform notes

The trusted verifier borrows a digit buffer that is cleared on release. The application owns durable rate limits, secure storage and the biometric prompt.

Keep the controlled count and deadline above the lock to carry them across navigation or remounts. Reset both on successful authorization. When restoring a lockout after process restart, derive a new monotonic deadline from the remaining lockout duration.

iOS covers the app-switcher preview. Android applies `FLAG_SECURE` to the activity and any separate window hosting the lock.
