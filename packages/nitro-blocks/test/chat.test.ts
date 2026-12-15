import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import {
  chatRows,
  dayKey,
  inlineWords,
  isPlain,
  parseInline,
  parseMarkdownLite,
  plainText,
  sendableText,
  spokenMessage,
  unseenCount,
  type ChatMessage,
  type ChatMessageRow,
  type ChatRow,
} from "../src/components/chat/primitive";
import { createChatModel, type ChatControl } from "../src/components/chat/use-chat";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import { chatStyles, reactionTargetLayout } from "../src/components/chat/styles";
import { startTypingDot } from "../src/components/chat/typing-motion";
import { createTestDriver, createTestRegistry } from "../src/testing";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute).getTime();
const message = (key: string, author: string, time: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  key,
  author,
  text: key,
  createdAt: time,
  ...extra,
});
const messages = (rows: ChatRow[]) => rows.filter((row): row is ChatMessageRow => row.type === "message");

test("rows run newest first with a date separator above each day's first message", () => {
  const rows = chatRows(
    [message("a", "ada", at(2, 9)), message("b", "me", at(2, 9, 1)), message("c", "ada", at(3, 10))],
    { me: "me" },
  );
  expect(rows.map((row) => row.key)).toEqual(["c", `day:${dayKey(at(3, 10))}`, "b", "a", `day:${dayKey(at(2, 9))}`]);
  expect(messages(rows).map((row) => row.own)).toEqual([false, true, false]);
});

test("consecutive messages from one sender group within the window and the same day", () => {
  const rows = messages(
    chatRows(
      [
        message("a", "ada", at(2, 9)),
        message("b", "ada", at(2, 9, 2)),
        message("c", "ada", at(2, 9, 20)),
        message("d", "me", at(2, 9, 21)),
      ],
      { me: "me" },
    ),
  ).reverse();
  expect(rows.map((row) => [row.key, row.groupStart, row.groupEnd])).toEqual([
    ["a", true, false],
    ["b", false, true],
    ["c", true, true],
    ["d", true, true],
  ]);
  const tight = messages(chatRows([message("a", "ada", at(2, 9)), message("b", "ada", at(2, 9, 1))], { me: "me", groupWindow: 30_000 }));
  expect(tight.every((row) => row.groupStart && row.groupEnd)).toBe(true);
});

test("the unread divider sits above the first unread message and breaks its group", () => {
  const rows = chatRows([message("a", "ada", at(2, 9)), message("b", "ada", at(2, 9, 1))], { me: "me", unreadFrom: "b" });
  expect(rows.map((row) => row.key)).toEqual(["b", "unread", "a", `day:${dayKey(at(2, 9))}`]);
  const [b, a] = messages(rows);
  expect(a?.groupEnd).toBe(true);
  expect(b?.groupStart).toBe(true);
});

test("typing sits at the bottom without the person and the loader at the top", () => {
  const rows = chatRows([message("a", "ada", at(2, 9))], { me: "me", typing: ["me", "ada"], loadingOlder: true });
  expect(rows[0]).toEqual({ type: "typing", key: "typing", authors: ["ada"] });
  expect(rows.at(-1)).toEqual({ type: "loader", key: "loader" });
  expect(chatRows([], { me: "me", typing: ["me"] })).toEqual([]);
});

test("a streaming message keeps its key while its text grows", () => {
  const first = chatRows([message("m", "bot", at(2, 9), { text: "Hel", streaming: true })], { me: "me" });
  const next = chatRows([message("m", "bot", at(2, 9), { text: "Hello", streaming: true })], { me: "me" });
  expect(first.map((row) => row.key)).toEqual(next.map((row) => row.key));
});

test("unseen counts messages from others after the last one seen", () => {
  const list = [message("a", "ada", 1), message("b", "me", 2), message("c", "ada", 3), message("d", "ada", 4)];
  expect(unseenCount(list, "a", "me")).toBe(2);
  expect(unseenCount(list, "d", "me")).toBe(0);
  expect(unseenCount(list, "zzz", "me")).toBe(0);
  expect(unseenCount(list, undefined, "me")).toBe(0);
});

test("markdown-lite parses inline runs and leaves unclosed markers literal", () => {
  expect(parseInline("a **b** *c* `d` [e](https://x.dev)")).toEqual([
    { text: "a " },
    { text: "b", bold: true },
    { text: " " },
    { text: "c", italic: true },
    { text: " " },
    { text: "d", code: true },
    { text: " " },
    { text: "e", link: "https://x.dev" },
  ]);
  expect(parseInline("half **open")).toEqual([{ text: "half **open" }]);
});

test("markdown-lite blocks: paragraphs join lines, bullets and fences, an open fence runs to the end", () => {
  const blocks = parseMarkdownLite("One\ntwo\n\n- first\n* second\n```\nlet x = 1\n```\nend");
  expect(blocks.map((block) => block.type)).toEqual(["paragraph", "bullet", "bullet", "code", "paragraph"]);
  expect(blocks[0]).toEqual({ type: "paragraph", inlines: [{ text: "One two" }] });
  expect(blocks[3]).toEqual({ type: "code", text: "let x = 1" });
  expect(parseMarkdownLite("```\nopen")).toEqual([{ type: "code", text: "open" }]);
  expect(plainText("**Hi** `there`\n- one")).toBe("Hi there\none");
});

test("formatted paragraphs split into styled words; plain ones stay one run", () => {
  expect(isPlain([{ text: "plain" }])).toBe(true);
  const words = inlineWords([{ text: "a b " }, { text: "c", bold: true }]);
  expect(words).toEqual([{ text: "a " }, { text: "b " }, { text: "c", bold: true }]);
});

test("a message is spoken with sender, reply, text, attachments, time and status", () => {
  expect(
    spokenMessage({ sender: "You", text: "**Hi**", reply: "Replying to Ada: Ok", attachments: ["Photo"], time: "9:41", status: "Read" }),
  ).toBe("You, Replying to Ada: Ok, Hi, Photo, 9:41, Read");
  expect(sendableText("  \n ")).toBeUndefined();
  expect(sendableText(" hi ")).toBe("hi");
});

function model(overrides: Partial<ChatControl> = {}) {
  const sent: [string, ActionSource][] = [];
  const view = { scrolled: 0, focused: 0 };
  const props: ChatControl = {
    label: "Ada",
    labels: {} as ChatControl["labels"],
    messages: [message("a", "ada", 1), message("f", "me", 2, { status: "failed" })],
    me: "me",
    participants: [{ id: "ada", name: "Ada" }],
    onSend: (text, details) => sent.push([text, details.source]),
    ...overrides,
  };
  const chat = createChatModel(() => props, {
    scrollToLatest: () => {
      view.scrolled += 1;
    },
    focus: () => {
      view.focused += 1;
      return true;
    },
  });
  return { chat, props, sent, view };
}

test("sending trims the draft, clears it and scrolls to the latest message", () => {
  const { chat, sent, view } = model();
  expect(chat.actions.send(undefined, "user")).toBe("unavailable");
  expect(chat.actions.setDraft("  hello ", "user")).toBe("accepted");
  expect(chat.actions.send(undefined, "user")).toBe("accepted");
  expect(sent).toEqual([["hello", "user"]]);
  expect(chat.draftStore.get()).toBe("");
  expect(view.scrolled).toBe(1);
  expect(chat.actions.send("direct", "agent")).toBe("accepted");
  expect(sent.at(-1)).toEqual(["direct", "agent"]);
});

test("a controlled draft only changes when the owner renders it", () => {
  const changes: string[] = [];
  const { chat, props } = model({ draft: "", onDraftChange: (next) => changes.push(next) });
  expect(chat.actions.setDraft("hi", "user")).toBe("requested");
  expect(chat.draftStore.get()).toBe("");
  props.draft = "hi";
  expect(chat.draftStore.get()).toBe("hi");
  expect(changes).toEqual(["hi"]);
});

test("a declined send keeps the draft; disabled chats refuse everything", () => {
  const { chat } = model({ onSend: (_, details) => details.preventDefault() });
  chat.actions.setDraft("keep", "user");
  expect(chat.actions.send(undefined, "user")).toBe("refused");
  expect(chat.draftStore.get()).toBe("keep");
  const disabled = model({ disabled: true });
  expect(disabled.chat.actions.send("x", "user")).toBe("disabled");
  expect(disabled.chat.actions.focusComposer("api")).toBe("disabled");
});

test("the agent must confirm again if the draft changes while the send prompt is open", async () => {
  const confirmations: string[] = [];
  let approve = () => {};
  const registry = createTestRegistry(({ message }) => {
    confirmations.push(message);
    return {
      approved: new Promise<boolean>((resolve) => {
        approve = () => resolve(true);
      }),
      cancel() {},
    };
  });
  const { chat, props, sent } = model();
  props.labels.confirmSend = { message: (text) => `Send ${text}?`, approve: "Send", cancel: "Cancel" };
  registry.setForeground("chat");
  registry.register("chat", [], () => ({
    component: "Chat",
    role: "log",
    name: "Ada",
    actions: { send: chat.agentSend },
  }));
  const agent = createTestDriver(registry);
  const ref = agent.snapshot()[0]!.ref;

  chat.actions.setDraft("  Original  ", "user");
  const first = agent.act({ steps: [{ ref, action: "send" }] });
  expect(confirmations).toEqual(["Send Original?"]);
  chat.actions.setDraft("Edited", "user");
  approve();
  expect(await first).toEqual([{ status: "refused" }]);
  expect(sent).toEqual([]);
  expect(chat.draftStore.get()).toBe("Edited");

  const second = agent.act({ steps: [{ ref, action: "send" }] });
  expect(confirmations.at(-1)).toBe("Send Edited?");
  approve();
  expect(await second).toEqual([{ status: "accepted" }]);
  expect(sent).toEqual([["Edited", "agent"]]);
  expect(chat.draftStore.get()).toBe("");
});

test("typing retains one pending timer per dot and cancels its current animation", () => {
  const pending = new Set<() => void>();
  const cancelled: boolean[] = [];
  const stop = startTypingDot(0, (raised) => () => cancelled.push(raised), (run) => {
    pending.add(run);
    return () => expect(pending.delete(run)).toBe(true);
  });
  for (let phase = 0; phase < 400; phase += 1) {
    expect(pending.size).toBe(1);
    const [run] = pending;
    if (!run) throw new Error("Missing typing phase");
    pending.delete(run);
    run();
  }
  stop();
  expect(pending.size).toBe(0);
  expect(cancelled).toEqual([true]);
});

test("interactive reactions reserve a 44 by 44 target around compact chips", () => {
  expect(reactionTargetLayout.minWidth).toBeGreaterThanOrEqual(44);
  expect(reactionTargetLayout.minHeight).toBeGreaterThanOrEqual(44);
  const state = { own: true, groupStart: true, groupEnd: true, failed: false, canSend: false, disabled: false };
  const chip = resolvePartStyle("reaction", { tokens: defaultTokens.light, variant: "default", size: "md", state }, chatStyles, undefined);
  expect(chip.layout?.minHeight).toBe(28);
});

test("retry runs only for failed messages; older messages load only while there are more", () => {
  const retried: string[] = [];
  let loads = 0;
  const { chat, props } = model({ onRetry: (entry) => retried.push(entry.key), hasOlder: true, onLoadOlder: () => (loads += 1) });
  expect(chat.actions.retry("a", "user")).toBe("unavailable");
  expect(chat.actions.retry("f", "agent")).toBe("accepted");
  expect(retried).toEqual(["f"]);
  expect(chat.actions.loadOlder("api")).toBe("accepted");
  props.loadingOlder = true;
  expect(chat.actions.loadOlder("api")).toBe("unavailable");
  expect(loads).toBe(1);
});

test("bubbles take the accent for own messages and danger for failed ones", () => {
  const tokens = defaultTokens.light;
  const state = { own: true, groupStart: true, groupEnd: true, failed: false, canSend: false, disabled: false };
  const own = resolvePartStyle("bubble", { tokens, variant: "default", size: "md", state }, chatStyles, undefined);
  expect(own.style?.background).toBe(tokens.colors.accent);
  const failed = resolvePartStyle("bubble", { tokens, variant: "default", size: "md", state: { ...state, failed: true } }, chatStyles, undefined);
  expect(failed.style?.background).toBe(tokens.colors.dangerSoft);
  const other = resolvePartStyle("message", { tokens, variant: "default", size: "md", state: { ...state, own: false } }, chatStyles, undefined);
  expect(other.layout?.justifyContent).toBe("flex-start");
});
