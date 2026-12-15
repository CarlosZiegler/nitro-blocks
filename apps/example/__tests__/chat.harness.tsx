import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider } from "nitro-blocks/agent";
import { Chat, chatPrimitive, type ChatLabels, type ChatMessage } from "nitro-blocks/chat";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { createTheme, ThemeProvider } from "nitro-blocks/theme";

const labels: ChatLabels = {
  composer: "Message",
  placeholder: "Message",
  send: "Send",
  attach: "Attach",
  jumpToLatest: "Jump to latest",
  newMessages: (count) => `${count} new`,
  unread: "Unread",
  typing: (names) => `${names.join(", ")} typing`,
  you: "You",
  status: { sending: "Sending", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Failed" },
  retry: "Retry",
  replyTo: (name, text) => `Reply to ${name}: ${text}`,
  reaction: (emoji, count) => `${emoji} ${count}`,
  day: () => "Today",
  loadingOlder: "Loading",
  incoming: (name, text) => `${name}: ${text}`,
  confirmSend: { message: (text) => `Send ${text}?`, approve: "Send", cancel: "Cancel" },
};

const base: ChatMessage[] = [
  { key: "a", author: "ada", text: "Hello", createdAt: Date.now() - 60_000 },
  { key: "b", author: "me", text: "Hi", createdAt: Date.now() - 30_000, status: "failed" },
];

it("sends from the agent after approval, retries a failed message and rebinds a streaming reply", async () => {
  const confirmations: string[] = [];
  const registry = createTestRegistry(({ message }) => {
    confirmations.push(message);
    return { approved: Promise.resolve(true), cancel() {} };
  });
  registry.setForeground("chat");
  const agent = createTestDriver(registry);
  const api = chatPrimitive.createApi();
  const sent: [string, ActionSource][] = [];
  const retried: string[] = [];

  const example = (messages: ChatMessage[]) => (
    <AgentProvider registry={registry} route="chat">
      <ThemeProvider scheme="light">
        <View layout={{ height: 600 }}>
          <Chat.Root
            label="Ada"
            labels={labels}
            me="me"
            participants={[{ id: "ada", name: "Ada" }]}
            messages={messages}
            api={api}
            keyboardAvoidance="none"
            onSend={(text, details) => {
              sent.push([text, details.source]);
            }}
            onRetry={(message) => {
              retried.push(message.key);
            }}
          />
        </View>
      </ThemeProvider>
    </AgentProvider>
  );

  const mounted = await render(example(base));
  await waitFor(() => {
    if (!agent.query({ role: "log", name: "Ada" })[0]) throw new Error("Missing chat");
    if (!agent.query({ role: "button", name: "Retry" })[0]) throw new Error("Missing retry button");
  });
  const chat = agent.query({ role: "log", name: "Ada" })[0];
  if (!chat) throw new Error("Missing chat");
  expect(chat.options?.map((option) => option.name)).toEqual(["Ada: Hello", "You: Hi"]);

  expect(await agent.act({ steps: [{ ref: chat.ref, action: "setDraft", args: { text: "On my way" } }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(await agent.act({ steps: [{ ref: chat.ref, action: "send" }] })).toEqual([{ status: "accepted" }]);
  expect(confirmations).toEqual(["Send On my way?"]);
  expect(sent).toEqual([["On my way", "agent"]]);

  expect(api.current?.send("   ", "api")).toBe("unavailable");
  expect(api.current?.retry("a", "api")).toBe("unavailable");
  expect(api.current?.retry("b", "api")).toBe("accepted");
  expect(retried).toEqual(["b"]);

  // A streamed reply keeps its key while its text grows.
  const streaming = (text: string, done: boolean): ChatMessage[] => [
    ...base,
    { key: "reply", author: "ada", text, createdAt: Date.now(), streaming: !done, markdown: true },
  ];
  await mounted.rerender(example(streaming("**Stre", false)));
  await mounted.rerender(example(streaming("**Streamed** reply", true)));
  await waitFor(() => {
    const names = agent.query({ role: "log", name: "Ada" })[0]?.options?.map((option) => option.name) ?? [];
    if (names.at(-1) !== "Ada: Streamed reply") throw new Error(`Unexpected ${names.at(-1)}`);
  });
  expect(api.current?.scrollToLatest()).toBe("accepted");
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("activates a reaction and stops typing motion when reduced motion changes or the chat unmounts", async () => {
  const reactions: string[] = [];
  const messages = [{ ...base[0]!, reactions: [{ emoji: "👍", count: 2, mine: true }] }];
  const example = (reducedMotion: boolean) => (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <View layout={{ height: 600 }}>
        <Chat.Root
          label="Ada"
          labels={labels}
          me="me"
          participants={[{ id: "ada", name: "Ada" }]}
          messages={messages}
          typing={["ada"]}
          keyboardAvoidance="none"
          onReact={(message, emoji, details) => reactions.push(`${message.key}:${emoji}:${details.source}`)}
        />
      </View>
    </ThemeProvider>
  );
  const mounted = await render(example(false));
  const support = new ExampleSupport();
  await waitFor(() => expect(support.activateAccessibilityElement("👍 2")).toBe(true));
  expect(reactions).toEqual(["a:👍:user"]);
  await mounted.rerender(example(true));
  await mounted.rerender(example(false));
  await mounted.unmount();
});

it("uses the current theme and instance styles for the composer", async () => {
  const theme = createTheme({
    components: { chat: { parts: { composer: { layout: { height: 100 } } } } },
    schemes: { dark: { components: { chat: { parts: { composer: { layout: { height: 120 } } } } } } },
  });
  let spacer: ViewRef | null = null;
  const example = (scheme: "light" | "dark", instanceHeight?: number) => (
    <ThemeProvider theme={theme} scheme={scheme}>
      <Chat.Root
        label="Ada"
        labels={labels}
        me="me"
        participants={[]}
        messages={[]}
        keyboardAvoidance="none"
        layout={{ flex: 0, height: 300 }}
        styles={instanceHeight === undefined ? undefined : {
          composer: () => ({ layout: { height: instanceHeight } }),
        }}
      >
        <View ref={(view) => { spacer = view; }} layout={{ flex: 1 }} />
        <Chat.Composer />
      </Chat.Root>
    </ThemeProvider>
  );
  const mounted = await render(example("light"));
  await waitFor(() => expect(spacer?.getFrame().height).toBeCloseTo(200, 0));
  await mounted.rerender(example("dark"));
  await waitFor(() => expect(spacer?.getFrame().height).toBeCloseTo(180, 0));
  await mounted.rerender(example("dark", 140));
  await waitFor(() => expect(spacer?.getFrame().height).toBeCloseTo(160, 0));
});
