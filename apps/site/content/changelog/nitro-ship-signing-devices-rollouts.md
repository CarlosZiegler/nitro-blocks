---
date: 2026-12-03T19:30:00+01:00
title: "Signing audit, ad hoc devices and Play rollouts in nitro-ship"
tags: ["improvement"]
families: []
summary: "`nitro-ship credentials` checks iOS certificates and profiles before they expire, `devices` registers ad hoc test phones, and Android submissions can use a staged rollout. Android builds also include a universal APK for testers."
---

```sh
nitro-ship credentials --platform ios --repair
nitro-ship devices add --via-url
nitro-ship submit --platform android --track production --rollout 10
```

[Compare nitro-ship with EAS](/docs/nitro-ship-vs-eas/) · [Publish your app](/docs/publish-your-app/)
