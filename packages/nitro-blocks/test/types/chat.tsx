import { Chat, chatPrimitive, type ChatLabels, type ChatMessage, type ChatProps } from "../../src/components/chat";

declare const labels: ChatLabels;
const messages: readonly ChatMessage[] = [
  { key: "1", author: "ada", text: "Hi", createdAt: 0 },
  { key: "2", author: "me", text: "**Hello**", createdAt: new Date(), status: "read", markdown: true },
];
const styles = {
  bubble: ({ tokens, state }) => ({ style: { background: state.own ? tokens.colors.success : tokens.colors.surface } }),
} satisfies ChatProps["styles"];
const api = chatPrimitive.createApi();

<Chat.Root label="Ada" labels={labels} messages={messages} me="me" participants={[{ id: "ada", name: "Ada" }]} styles={styles} api={api} />;
<Chat.Root label="Ada" labels={labels} messages={messages} me="me" participants={[]} keyboardAvoidance="none">
  <Chat.Messages />
  <Chat.Composer />
</Chat.Root>;

api.current?.send("text", "agent");
api.current?.setDraft("draft");
// @ts-expect-error Status is a fixed set.
const wrong: ChatMessage = { key: "3", author: "me", text: "", createdAt: 0, status: "lost" };
// @ts-expect-error Labels are required: the kit ships no English defaults.
<Chat.Root label="Ada" messages={messages} me="me" participants={[]} />;
// @ts-expect-error Keyboard avoidance is auto or none.
<Chat.Root label="Ada" labels={labels} messages={messages} me="me" participants={[]} keyboardAvoidance="always" />;
void wrong;
