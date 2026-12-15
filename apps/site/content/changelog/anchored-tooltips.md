---
date: 2026-12-04T02:00:00+01:00
title: "Hints beside controls"
tags: ["new-component"]
families: ["tooltip"]
summary: "Tooltip adds a short hint beside a control on long press, hover, or keyboard focus. A rich tooltip can include an action."
---

```tsx
import { IconButton } from "nitro-blocks/icon-button";
import { Tooltip } from "nitro-blocks/tooltip";

<Tooltip.Root content="Archive conversation">
  <IconButton.Root label="Archive" icon="archivebox" onPress={() => {}} />
</Tooltip.Root>;
```

[Tooltip](/docs/components/tooltip/)
