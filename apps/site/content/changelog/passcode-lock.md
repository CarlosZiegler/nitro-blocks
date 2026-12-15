---
date: 2026-12-03
title: "Masked passcode entry"
tags: ["new-component"]
families: ["passcode-lock"]
summary: "Masked passcode entry with confirmation, lockout and app-switcher privacy."
---

```tsx
import { PasscodeLock, type VerifyPasscode } from "nitro-blocks/passcode-lock";

function WalletLock({ verify }: { verify: VerifyPasscode }) {
  return <PasscodeLock.Root label="Authorize transfer" length={4} verify={verify} />;
}
```

[Read the PasscodeLock documentation](/docs/components/passcode-lock/)
