# Chat

Chat shows a conversation: a recycled message list that starts at the newest message, and a composer that stays above the keyboard. It covers person-to-person chats and streamed replies from a language model. Use `ListGroup` for a static list of messages, such as notifications.

## Anatomy

```tsx
import { Chat, type ChatLabels } from "nitro-blocks/chat";

declare const labels: ChatLabels;

<Chat.Root label="Ada" labels={labels} messages={[]} me="me" participants={[]}>
  <Chat.Messages />
  <Chat.Composer />
</Chat.Root>;
```

| Part | Description |
| --- | --- |
| `Chat.Root` | Owns the draft, the actions, the controller and the agent registration. Without children it renders `Messages` and `Composer`. |
| `Chat.Messages` | The inverted, recycled message list with date separators, the unread divider, the typing indicator and the jump-to-latest button. |
| `Chat.Composer` | The growing message field with the attachment and send buttons. |
| `Chat.MessageText` | Message text, plain or markdown-lite. Usable on its own. |
| `Chat.TypingDots` | The three animated dots. Usable on its own. |

## Usage

Strings come from the app's catalog in the person's language; the family has no English defaults.

```tsx
import { useState } from "react";
import { Chat, type ChatLabels, type ChatMessage } from "nitro-blocks/chat";

const labels: ChatLabels = {
  composer: "Message",
  send: "Send",
  attach: "Add attachment",
  jumpToLatest: "Jump to latest",
  newMessages: (count) => `${count} new messages`,
  unread: "Unread messages",
  typing: (names) => `${names.join(", ")} typing`,
  you: "You",
  status: { sending: "Sending", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Not sent" },
  retry: "Try again",
  replyTo: (name, text) => `Reply to ${name}: ${text}`,
  reaction: (emoji, count, mine) => `${emoji} ${count}${mine ? ", including you" : ""}`,
  day: (date) => date.toDateString(),
  loadingOlder: "Loading earlier messages",
  incoming: (name, text) => `${name}: ${text}`,
  confirmSend: { message: (text) => `Send “${text}”?`, approve: "Send", cancel: "Cancel" },
};

export function Conversation() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  return (
    <Chat.Root
      label="Amara Linden"
      labels={labels}
      me="me"
      participants={[{ id: "amara", name: "Amara Linden" }]}
      messages={messages}
      onSend={(text) =>
        setMessages((list) => [...list, { key: String(Date.now()), author: "me", text, createdAt: Date.now(), status: "sending" }])
      }
    />
  );
}
```

`messages` are chronological, the newest last. Each message needs a `key` from its record id and an `author` from `participants` or `me`.

## States

- **Grouping**: consecutive messages from one sender within `groupWindow` (5 minutes) on the same day form a group. Only the last message of a group shows the avatar, the time and the status.
- **Status**: own messages show `sending`, `sent`, `delivered`, `read` or `failed`. A failed message turns red and offers a retry button and a retry action.
- **Replies, attachments and reactions**: `replyTo` shows a quote above the text, `attachments` show image thumbnails, and `reactions` show chips below the bubble. With `onReact` the chips toggle.
- **Separators**: a date separator stands above each day's first message, with the text from `labels.day`. `unreadFrom` places the unread divider above that message.
- **Typing**: `typing` lists the participants who are typing. The indicator is the newest row.
- **Older messages**: when the person scrolls near the oldest message while `hasOlder` is true, `onLoadOlder` runs. `loadingOlder` shows a spinner. Older messages join the top of the list, so what the person reads does not move.
- **Jump to latest**: away from the newest message a floating button appears. It counts the messages from others that arrived since.
- **Streaming**: Set `streaming: true` on a message whose text is still arriving and replace its `text` as tokens come in. The message keeps its `key`, so the list updates one cell and the rest stay in place. Dots follow the text until `streaming` turns false. With `markdown: true` the text renders markdown-lite: paragraphs, `-` bullets, fenced code, `**bold**`, `*italic*`, inline code and links shown as text. Markers that are not closed yet stay plain text, so a sentence never changes style halfway through the stream.
- **Disabled**: `disabled` refuses sending, retries, reactions and draft changes from every source.
- **Empty draft**: the send button is dimmed and slightly smaller. It springs to full size when the draft has text.
- **Failed**: the bubble uses `dangerSoft` and the time line reads the failed status.

## Controlled

```tsx
import { useState } from "react";
import { Chat, type ChatLabels } from "nitro-blocks/chat";

declare const labels: ChatLabels;

export function DraftChat() {
  const [draft, setDraft] = useState("");
  return <Chat.Root label="Support" labels={labels} me="me" participants={[]} messages={[]} draft={draft} onDraftChange={setDraft} />;
}
```

## Layout

The composer follows the keyboard with the renderer's keyboard inset, frame by frame while the keyboard moves, and keeps clear of the home indicator. Dragging the list down dismisses the keyboard interactively on iOS; on Android a drag hides it. Set `keyboardAvoidance="none"` when the screen around the chat already makes room for the keyboard.

## Props

### Chat.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | | Required. The conversation's spoken and agent name. |
| `labels` | `ChatLabels` | | Required. Every word the chat shows or speaks. |
| `messages` | `readonly ChatMessage[]` | | Required. Chronological, the newest last. |
| `me` | `string` | | Required. The person's own participant id. |
| `participants` | `readonly ChatParticipant[]` | | Required. Names and avatars by id. |
| `typing` | `readonly string[]` | | Participants typing now. |
| `unreadFrom` | `string` | | Key of the first unread message. |
| `groupWindow` | `number` | `300000` | Milliseconds within which messages from one sender group. |
| `locale` | `string` | device | Locale of message times. |
| `draft` | `string` | | Controlled draft. |
| `defaultDraft` | `string` | `""` | Initial draft when uncontrolled. |
| `onDraftChange` | `(draft: string, details: ActionDetails) => void` | | Before the draft changes. |
| `onSend` | `(text: string, details: ActionDetails) => void` | | Sends trimmed text. `preventDefault()` keeps the draft. |
| `onRetry` | `(message: ChatMessage, details: ActionDetails) => void` | | Retries a failed message. |
| `onReact` | `(message: ChatMessage, emoji: string, details: ActionDetails) => void` | | Toggles a reaction chip. |
| `onAttach` | `(details: ActionDetails) => void` | | Shows the attachment button. |
| `hasOlder` | `boolean` | `false` | More messages exist before the oldest one. |
| `loadingOlder` | `boolean` | `false` | Shows the spinner at the top. |
| `onLoadOlder` | `() => void` | | Runs near the oldest message while `hasOlder` is true. |
| `keyboardAvoidance` | `"auto" \| "none"` | `"auto"` | Keeps the composer above the keyboard and the home indicator. |
| `composer` | `boolean` | `true` | False renders the list only. |
| `disabled` | `boolean` | `false` | Refuses every action. |
| `api` | `Controller<ChatActions>` | | From `chatPrimitive.createApi()`. |
| `agentId` | `string` | | Agent identity. |
| `styles` | `ChatStyles` | | Per-part style resolvers. |
| `layout` | `LayoutStyleProps` | | Layout of the root. |
| `children` | `ReactNode` | `Messages` and `Composer` | Custom anatomy. |

### Chat.Messages, Chat.Composer

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ChatPart` | `"list"` or `"composer"` | Resolve another part's style. |

### Chat.MessageText

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | `string` | | Required. The message text. |
| `markdown` | `boolean` | `false` | Renders markdown-lite. |
| `color` | `string` | `foreground` | Text color. |

### Chat.TypingDots

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `color` | `string` | | Required. Dot color. |
| `reducedMotion` | `boolean` | | Required. True keeps the dots still. |

## Controller API

```tsx
import { Chat, chatPrimitive, type ChatLabels } from "nitro-blocks/chat";

declare const labels: ChatLabels;
const api = chatPrimitive.createApi();
<Chat.Root api={api} label="Ada" labels={labels} me="me" participants={[]} messages={[]} />;
api.current?.setDraft("On my way");
api.current?.send();
```

| Action | Signature | Result |
| --- | --- | --- |
| `send` | `(text?: string, source?: ActionSource) => ActionStatus` | Sends `text` or the draft; a sent draft clears. `unavailable` for empty text. |
| `setDraft` | `(text: string, source?: ActionSource) => ChangeStatus` | `requested` while a controlled owner has not rendered. |
| `retry` | `(key: string, source?: ActionSource) => ActionStatus` | `unavailable` unless the message failed. |
| `react` | `(key: string, emoji: string, source?: ActionSource) => ActionStatus` | Runs `onReact`. |
| `scrollToLatest` | `(source?: ActionSource) => ActionStatus` | Scrolls to the newest message. |
| `loadOlder` | `(source?: ActionSource) => ActionStatus` | Runs `onLoadOlder` when `hasOlder` and nothing is loading. |
| `focusComposer` | `(source?: ActionSource) => ActionStatus` | Focuses the message field. |

## Styles

Set app-wide defaults with `createTheme({ components: { chat: { parts: … } } })`. Instance styles take precedence. The theme uses the `default` variant and `md` size.

```tsx
import { Chat, type ChatLabels, type ChatStyles } from "nitro-blocks/chat";

declare const labels: ChatLabels;
const styles: ChatStyles = {
  bubble: ({ tokens, state }) => ({ style: { background: state.own ? tokens.colors.success : tokens.colors.surface } }),
};
<Chat.Root styles={styles} label="Team" labels={labels} me="me" participants={[]} messages={[]} />;
```

Parts: `root`, `list`, `message`, `bubble`, `text`, `meta`, `avatar`, `reply`, `reactions`, `reaction`, `attachment`, `separator`, `unread`, `typing`, `composer`, `input`, `send`, `jump`. Resolvers receive `state: { own; groupStart; groupEnd; failed; canSend; disabled }`. Custom children opt in with `useChatPart(props, "bubble")`.

## Accessibility

- Each message is one element read as sender, quote, text, attachment names, reactions, time and status, e.g. "Ada, See you at 5, 9:41". A failed message adds a retry action, and each reaction chip is an action when `onReact` is set.
- Date separators and the unread divider are headings, so the rotor moves between days.
- A message from someone else is announced once with `labels.incoming`, on arrival or when its stream ends.
- The jump button's hint says how many new messages wait below. The typing indicator reads `labels.typing`.
- Haptics: a light impact when the person sends by touch.
- Motion: Messages slide in as the list inserts them. The typing dots pulse in turn and the jump and send buttons spring between states, all as native animations. With Reduce Motion the list inserts without animation, the dots stay still and the buttons change at once.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `setDraft` | `{ text: string }` | Component `Chat`, role `log`, value = the draft, text = the newest message, options = the newest 50 messages. |
| `send` | `{ text?: string }` | Waits for a person to approve `labels.confirmSend`. When sending the draft, editing it while the prompt is open requires a new confirmation. |
| `retry` | `{ key: string }` | |
| `react` | `{ key: string; emoji: string }` | |
| `scrollToLatest` / `loadOlder` / `focusComposer` | none | |

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| List | The renderer's recycled `UICollectionView`, flipped by `NativeScrollEdges`; each cell flips back. Older messages append at the far end, so loading them keeps the position. | The renderer's `RecyclerView`, flipped the same way. The harness tests pass on the Pixel 7a emulator. |
| Edges | Key-value observation of the offset; JavaScript hears only when the newest or oldest edge is crossed. | Scroll and layout listeners on the UI thread. |
| Keyboard | `useKeyboardInset()` tracks the keyboard frame by frame; `keyboardDismissMode = .interactive`. | Window insets animation; a drag hides the keyboard. Not yet verified on a device. |
| Text | Formatted paragraphs wrap word by word because the renderer's text has no styled spans; italic reads lighter because it has no italic face. | Same. |
| New messages while reading older ones | A message inserted at the newest end moves the visible messages up by its height. | Same. |
