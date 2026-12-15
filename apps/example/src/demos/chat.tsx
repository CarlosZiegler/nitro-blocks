import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Chat, chatPrimitive, type ChatLabels, type ChatMessage, type ChatParticipant } from "nitro-blocks/chat";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { useKeyboardCover } from "../shell/keyboard";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A conversation with two friends, or with an assistant that streams its reply in Markdown.",
    controller: "Controller",
    scenario: "Conversation",
    people: "People",
    assistant: "Assistant",
    amara: "Amara Linden",
    gemma: "Gemma Holt",
    bot: "Assistant",
    composer: "Message",
    placeholder: "Message",
    send: "Send",
    attach: "Add attachment",
    jumpToLatest: "Jump to latest",
    newMessages: "{count} new messages",
    unread: "Unread",
    typingOne: "{name} is typing",
    typingMany: "{names} are typing",
    you: "You",
    sending: "Sending",
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    failed: "Not delivered",
    retry: "Retry",
    replyTo: "Replying to {name}: {text}",
    reaction: "{emoji} {count}",
    reactionMine: "{emoji} {count}, including you",
    today: "Today",
    yesterday: "Yesterday",
    loadingOlder: "Loading older messages",
    incoming: "{name}: {text}",
    confirmSend: "Send “{text}”?",
    approve: "Send",
    cancel: "Cancel",
    photo: "Photo of the harbour at dusk",
    m1: "Morning! Did the route notes arrive?",
    m2: "They did. The ferry times are on page 3.",
    m3: "Perfect. I'll read them on the train.",
    m4: "Can we meet at 5 to go through it?",
    m5: "5 works. Bring the map 🗺️",
    m6: "Here is the harbour from yesterday",
    m7: "Lovely light!",
    m8: "Sending the draft now",
    older: "An older message, number {n}",
    ask: "Ask the assistant",
    question: "Summarize the ferry timetable in three points.",
    answer:
      "Here is the **short version**:\n- Boats leave the *north pier* every *20 minutes*.\n- The last boat back leaves at `22:40`.\n- Bikes ride free on weekdays.\n\n```\nNorth pier → Island: 12 min\n```\nRead more in [the timetable](https://example.com).",
    greeting: "Hi! Ask me anything about the ferry timetable.",
    jump: "Jump to latest (api)",
    draft: "Set a draft (api)",
    sendDraft: "Send the draft (api)",
    draftText: "See you at five",
  },
});

const minute = 60_000;

function useLabels(t: ReturnType<typeof useStrings<(typeof strings)["en"]>>): ChatLabels {
  return useMemo<ChatLabels>(
    () => ({
      composer: t.composer,
      placeholder: t.placeholder,
      send: t.send,
      attach: t.attach,
      jumpToLatest: t.jumpToLatest,
      newMessages: (count) => format(t.newMessages, { count }),
      unread: t.unread,
      typing: (names) =>
        names.length === 1 ? format(t.typingOne, { name: names[0] ?? "" }) : format(t.typingMany, { names: names.join(", ") }),
      you: t.you,
      status: { sending: t.sending, sent: t.sent, delivered: t.delivered, read: t.read, failed: t.failed },
      retry: t.retry,
      replyTo: (name, text) => format(t.replyTo, { name, text }),
      reaction: (emoji, count, mine) => format(mine ? t.reactionMine : t.reaction, { emoji, count }),
      day: (date) => {
        const today = new Date();
        const yesterday = new Date(Date.now() - 24 * 60 * minute);
        if (date.toDateString() === today.toDateString()) return t.today;
        if (date.toDateString() === yesterday.toDateString()) return t.yesterday;
        return date.toLocaleDateString();
      },
      loadingOlder: t.loadingOlder,
      incoming: (name, text) => format(t.incoming, { name, text }),
      confirmSend: { message: (text) => format(t.confirmSend, { text }), approve: t.approve, cancel: t.cancel },
    }),
    [t],
  );
}

function seed(t: (typeof strings)["en"]): ChatMessage[] {
  const now = Date.now();
  const day = 24 * 60 * minute;
  return [
    { key: "m1", author: "amara", text: t.m1, createdAt: now - day - 40 * minute },
    { key: "m2", author: "me", text: t.m2, createdAt: now - day - 38 * minute, status: "read" },
    { key: "m3", author: "amara", text: t.m3, createdAt: now - day - 37 * minute, reactions: [{ emoji: "👍", count: 1, mine: true }] },
    {
      key: "m6",
      author: "gemma",
      text: t.m6,
      createdAt: now - 50 * minute,
      attachments: [{ key: "harbour", label: t.photo, aspectRatio: 4 / 3 }],
    },
    { key: "m7", author: "amara", text: t.m7, createdAt: now - 48 * minute, replyTo: { author: "gemma", text: t.m6 } },
    { key: "m4", author: "amara", text: t.m4, createdAt: now - 12 * minute },
    { key: "m5", author: "me", text: t.m5, createdAt: now - 10 * minute, status: "delivered", reactions: [{ emoji: "😄", count: 2 }] },
    { key: "m8", author: "me", text: t.m8, createdAt: now - 2 * minute, status: "failed" },
  ];
}

function olderPage(t: (typeof strings)["en"], before: number, page: number): ChatMessage[] {
  return Array.from({ length: 15 }, (_, index) => ({
    key: `old-${page}-${index}`,
    author: index % 3 === 0 ? "me" : "amara",
    text: format(t.older, { n: page * 15 + index + 1 }),
    createdAt: before - (15 - index) * 7 * minute,
    status: index % 3 === 0 ? ("read" as const) : undefined,
  }));
}

function PeopleChat() {
  const t = useStrings(strings);
  const labels = useLabels(t);
  const [messages, setMessages] = useState<ChatMessage[]>(() => seed(t));
  const [typing, setTyping] = useState<string[]>([]);
  const [pages, setPages] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [api] = useState(chatPrimitive.createApi);
  const participants = useMemo<ChatParticipant[]>(
    () => [
      { id: "amara", name: t.amara },
      { id: "gemma", name: t.gemma },
    ],
    [t],
  );
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, run: () => void) => timers.current.push(setTimeout(run, ms));

  const send = (text: string) => {
    const key = `me-${Date.now()}`;
    setMessages((list) => [...list, { key, author: "me", text, createdAt: Date.now(), status: "sending" }]);
    later(500, () => setMessages((list) => list.map((m) => (m.key === key ? { ...m, status: "delivered" } : m))));
    later(900, () => setTyping(["amara"]));
    later(2600, () => {
      setTyping([]);
      setMessages((list) => [
        ...list.map((m) => (m.key === key ? { ...m, status: "read" as const } : m)),
        { key: `amara-${Date.now()}`, author: "amara", text: t.m3, createdAt: Date.now() },
      ]);
    });
  };

  return (
    <>
      <Chat.Root
        label={t.amara}
        labels={labels}
        me="me"
        participants={participants}
        messages={messages}
        typing={typing}
        unreadFrom="m4"
        api={api}
        agentId="people-chat"
        hasOlder={pages < 3}
        loadingOlder={loadingOlder}
        keyboardAvoidance="none"
        onLoadOlder={() => {
          setLoadingOlder(true);
          later(700, () => {
            setMessages((list) => [...olderPage(t, Number(list[0]?.createdAt ?? Date.now()), pages), ...list]);
            setPages((count) => count + 1);
            setLoadingOlder(false);
          });
        }}
        onSend={(text) => send(text)}
        onRetry={(message) => {
          setMessages((list) => list.map((m) => (m.key === message.key ? { ...m, status: "sending" } : m)));
          later(600, () => setMessages((list) => list.map((m) => (m.key === message.key ? { ...m, status: "delivered" } : m))));
        }}
        onReact={(message, emoji) =>
          setMessages((list) =>
            list.map((m) =>
              m.key !== message.key
                ? m
                : {
                    ...m,
                    reactions: (m.reactions ?? []).map((r) =>
                      r.emoji === emoji ? { ...r, mine: !r.mine, count: r.count + (r.mine ? -1 : 1) } : r,
                    ),
                  },
            ),
          )
        }
        onAttach={() => {}}
      />
      <ControllerRow
        onJump={() => api.current?.scrollToLatest()}
        onDraft={() => api.current?.setDraft(t.draftText)}
        onSend={() => api.current?.send()}
      />
    </>
  );
}

function AssistantChat() {
  const t = useStrings(strings);
  const labels = useLabels(t);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { key: "hello", author: "bot", text: t.greeting, createdAt: Date.now() - minute, markdown: true },
  ]);
  const stream = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stop = () => {
    if (stream.current !== undefined) clearInterval(stream.current);
  };
  useEffect(() => stop, []);
  const participants = useMemo<ChatParticipant[]>(() => [{ id: "bot", name: t.bot }], [t]);

  const ask = (question: string) => {
    const reply = `bot-${Date.now()}`;
    const tokens = t.answer.match(/\S+\s*|\s+/g) ?? [];
    setMessages((list) => [
      ...list,
      { key: `me-${Date.now()}`, author: "me", text: question, createdAt: Date.now(), status: "read" },
      { key: reply, author: "bot", text: "", createdAt: Date.now(), streaming: true, markdown: true },
    ]);
    let index = 0;
    stop();
    // Tokens arrive about every 60 ms, like a fast language model. The reply keeps its key.
    stream.current = setInterval(() => {
      index += 1;
      const done = index >= tokens.length;
      setMessages((list) =>
        list.map((m) => (m.key === reply ? { ...m, text: tokens.slice(0, index).join(""), streaming: !done } : m)),
      );
      if (done) stop();
    }, 60);
  };

  return (
    <>
      <Chat.Root
        label={t.bot}
        labels={labels}
        me="me"
        participants={participants}
        messages={messages}
        keyboardAvoidance="none"
        onSend={(text) => ask(text)}
      />
      <ControllerSection>
        <Button.Root label={t.ask} variant="secondary" size="sm" onPress={() => ask(t.question)} />
      </ControllerSection>
    </>
  );
}

function ControllerRow({ onJump, onDraft, onSend }: { onJump(): void; onDraft(): void; onSend(): void }) {
  const t = useStrings(strings);
  return (
    <ControllerSection>
      <Button.Root label={t.jump} variant="tertiary" size="sm" onPress={onJump} />
      <Button.Root label={t.draft} variant="tertiary" size="sm" onPress={onDraft} />
      <Button.Root label={t.sendDraft} variant="tertiary" size="sm" onPress={onSend} />
    </ControllerSection>
  );
}

/** A full-screen conversation: the chat fills the screen, as it would in an app. */
export default function ChatDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardCover();
  const [scenario, setScenario] = useState<"people" | "assistant">("people");
  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top + tokens.spacing.lg,
        paddingBottom: keyboard > 0 ? keyboard : insets.bottom + CONTROL_BAR_CLEARANCE,
      }}
      style={{ background: tokens.colors.background }}
    >
      <View layout={{ gap: tokens.spacing.xxxl, paddingHorizontal: tokens.spacing.gutter, paddingBottom: tokens.spacing.sm }}>
        <DemoIntro />
        <DemoSection title={t.example} description={t.exampleNote}>
          <SegmentedControl.Root
            label={t.scenario}
            value={scenario}
            onValueChange={(next) => setScenario(next as "people" | "assistant")}
          >
            <SegmentedControl.Segment value="people" label={t.people} />
            <SegmentedControl.Segment value="assistant" label={t.assistant} />
          </SegmentedControl.Root>
        </DemoSection>
      </View>
      {scenario === "people" ? <PeopleChat /> : <AssistantChat />}
    </View>
  );
}

/** The demo controls under the conversation. Defined last so the page reads Example, then Controller. */
function ControllerSection({ children }: { children: ReactNode }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  return (
    <View layout={{ paddingHorizontal: tokens.spacing.gutter, paddingTop: tokens.spacing.sm }}>
      <DemoSection title={t.controller}>
        <DemoRow>{children}</DemoRow>
      </DemoSection>
    </View>
  );
}
