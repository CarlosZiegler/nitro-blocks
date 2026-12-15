---
date: 2026-12-04T02:00:00+01:00
title: "Navigation from the edge"
tags: ["new-component"]
families: ["navigation-drawer"]
summary: "NavigationDrawer keeps top-level destinations in a side panel. It can overlay the screen or sit beside the content on wide layouts."
---

```tsx
import { NavigationDrawer } from "nitro-blocks/navigation-drawer";

<NavigationDrawer.Root label="Mailboxes" items={[{ key: "inbox", label: "Inbox" }]}>
  <NavigationDrawer.Trigger label="Open mailboxes" />
</NavigationDrawer.Root>;
```

[NavigationDrawer](/docs/components/navigation-drawer/)
