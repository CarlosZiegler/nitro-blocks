---
date: 2026-12-03
title: "Chat conversations"
tags: ["new-component"]
families: ["chat"]
summary: "A conversation with recycled messages, streaming replies, reactions and a composer that follows the keyboard."
---

```tsx
import { Chat, type ChatProps } from "nitro-blocks/chat";

export function Conversation(props: Pick<ChatProps, "labels" | "messages" | "participants" | "me" | "onSend">) {
  return <Chat.Root label="Conversation" {...props} />;
}
```

[Read the Chat documentation](/docs/components/chat/)
