---
date: 2026-12-03T02:21:41+01:00
title: "Signed JavaScript updates with NitroOTA"
tags: ["improvement"]
families: []
summary: "NitroOTA lets an installed app fetch a signed JavaScript update for its matching runtime. Start with a dry run to check compatibility against the store build before uploading anything."
---

```sh
bun run nitro-ship update --platform ios --channel production --rollout 5 --dry-run
```

[Publish a signed update](/docs/ota-updates/)
