import type { ImageProps } from "nitro-ui-renderer";
import { definePrimitive, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";

/** Delivery of an own message. `failed` offers a retry. */
export type ChatMessageStatus = "sending" | "sent" | "delivered" | "read" | "failed";

/** An image attached to a message. `label` names it for VoiceOver, TalkBack and the agent. */
export type ChatAttachment = {
  key: string;
  label: string;
  /** What the renderer's `Image` takes: a loader or a loaded image. */
  image?: ImageProps["image"];
  /** Width over height. Defaults to 4:3. */
  aspectRatio?: number;
};

export type ChatReaction = {
  emoji: string;
  count: number;
  /** The person reacted with this emoji. */
  mine?: boolean;
};

export type ChatMessage = {
  /** The record id. Never an index: grouping, streaming and recycling follow it. */
  key: string;
  /** The participant id of the sender. */
  author: string;
  text: string;
  /** When the message was sent, as a `Date` or epoch milliseconds. */
  createdAt: Date | number;
  status?: ChatMessageStatus;
  reactions?: readonly ChatReaction[];
  /** A quoted message shown above the text. */
  replyTo?: { author: string; text: string };
  attachments?: readonly ChatAttachment[];
  /** The text is still arriving, e.g. from a language model. Updates keep the same `key`. */
  streaming?: boolean;
  /** Renders bold, italic, inline code, links, bullets and code blocks. */
  markdown?: boolean;
};

export type ChatParticipant = {
  id: string;
  name: string;
  /** Avatar image, as `Avatar` takes it, with its cache key. */
  image?: ImageProps["image"];
  sourceKey?: string;
};

export type ChatActions = {
  /** Scrolls to the newest message. */
  scrollToLatest(source?: ActionSource): ActionStatus;
  /** Sends `text`, or the current draft, and clears the draft. */
  send(text?: string, source?: ActionSource): ActionStatus;
  retry(key: string, source?: ActionSource): ActionStatus;
  setDraft(text: string, source?: ActionSource): ChangeStatus;
  focusComposer(source?: ActionSource): ActionStatus;
  /** Asks for older messages when `hasOlder` is true and none are loading. */
  loadOlder(source?: ActionSource): ActionStatus;
  react(key: string, emoji: string, source?: ActionSource): ActionStatus;
};

export type ChatState = {
  /** The message (or bubble part) belongs to the person. */
  own: boolean;
  /** First message of a run from one sender: more space above it. */
  groupStart: boolean;
  /** Last message of a run: shows the avatar, time and status. */
  groupEnd: boolean;
  failed: boolean;
  /** The composer has text to send. */
  canSend: boolean;
  disabled: boolean;
};

export const chatPrimitive = definePrimitive<ChatState, ChatActions>()({
  parts: [
    "root",
    "list",
    "message",
    "bubble",
    "text",
    "meta",
    "avatar",
    "reply",
    "reactions",
    "reaction",
    "attachment",
    "separator",
    "unread",
    "typing",
    "composer",
    "input",
    "send",
    "jump",
  ],
});

export const chatMetrics = {
  /** Consecutive messages from one sender within this many milliseconds form a group. */
  groupWindow: 5 * 60 * 1000,
  avatar: 32,
  /** Points from the newest message inside which the list counts as showing the latest. */
  latestThreshold: 72,
  /** Points from the oldest message at which older messages are requested. */
  olderThreshold: 480,
  /** Widest a bubble gets, as a share of the list's width. */
  bubbleWidth: 0.78,
  attachmentWidth: 200,
  /** Milliseconds between the typing dots' pulses. */
  typingCycle: 1200,
} as const;

export function messageTime(message: Pick<ChatMessage, "createdAt">): number {
  return typeof message.createdAt === "number" ? message.createdAt : message.createdAt.getTime();
}

/** Calendar day in local time, as a sortable key. */
export function dayKey(time: number): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export type ChatMessageRow = {
  type: "message";
  key: string;
  message: ChatMessage;
  own: boolean;
  groupStart: boolean;
  groupEnd: boolean;
};
export type ChatRow =
  | ChatMessageRow
  | { type: "separator"; key: string; time: number }
  | { type: "unread"; key: string }
  | { type: "typing"; key: string; authors: readonly string[] }
  | { type: "loader"; key: string };

export type ChatRowOptions = {
  me: string;
  /** Key of the first unread message: the divider goes above it. */
  unreadFrom?: string;
  typing?: readonly string[];
  loadingOlder?: boolean;
  groupWindow?: number;
};

/**
 * The rows of the list, newest first, as the inverted list draws them from the bottom up:
 * typing indicator, messages with their group flags, the unread divider above the first unread
 * message, a date separator above each day's first message, and the loader for older messages.
 * `messages` are in chronological order.
 */
export function chatRows(messages: readonly ChatMessage[], options: ChatRowOptions): ChatRow[] {
  const window = options.groupWindow ?? chatMetrics.groupWindow;
  const chronological: ChatRow[] = [];
  let previous: ChatMessage | undefined;
  let previousDay: string | undefined;
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (!message) continue;
    const time = messageTime(message);
    const day = dayKey(time);
    const unread = message.key === options.unreadFrom;
    if (day !== previousDay) chronological.push({ type: "separator", key: `day:${day}`, time });
    if (unread) chronological.push({ type: "unread", key: "unread" });
    const next = messages[index + 1];
    const joinsPrevious =
      previous !== undefined &&
      previous.author === message.author &&
      day === previousDay &&
      !unread &&
      time - messageTime(previous) <= window;
    const joinsNext =
      next !== undefined &&
      next.author === message.author &&
      dayKey(messageTime(next)) === day &&
      next.key !== options.unreadFrom &&
      messageTime(next) - time <= window;
    chronological.push({
      type: "message",
      key: message.key,
      message,
      own: message.author === options.me,
      groupStart: !joinsPrevious,
      groupEnd: !joinsNext,
    });
    previous = message;
    previousDay = day;
  }
  if (options.loadingOlder) chronological.unshift({ type: "loader", key: "loader" });
  const typing = (options.typing ?? []).filter((author) => author !== options.me);
  if (typing.length > 0) chronological.push({ type: "typing", key: "typing", authors: typing });
  return chronological.reverse();
}

/** The newest message, or undefined. */
export function latestMessage(messages: readonly ChatMessage[]): ChatMessage | undefined {
  return messages[messages.length - 1];
}

/**
 * How many messages from others arrived after `seenKey`, the newest message the person saw
 * at the bottom of the list. Unknown keys count nothing.
 */
export function unseenCount(messages: readonly ChatMessage[], seenKey: string | undefined, me: string): number {
  if (seenKey === undefined) return 0;
  let index = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.key === seenKey) {
      index = i;
      break;
    }
  }
  if (index < 0) return 0;
  let count = 0;
  for (let i = index + 1; i < messages.length; i += 1) if (messages[i]?.author !== me) count += 1;
  return count;
}

/** Text the composer can send: trimmed, and not only whitespace. */
export function sendableText(draft: string): string | undefined {
  const text = draft.trim();
  return text.length > 0 ? text : undefined;
}

/** A message read as one sentence: sender, text, attachments, time and status. */
export function spokenMessage(parts: {
  sender: string;
  text: string;
  reply?: string;
  attachments?: readonly string[];
  reactions?: string;
  time: string;
  status?: string;
}): string {
  return [parts.sender, parts.reply, plainText(parts.text), ...(parts.attachments ?? []), parts.reactions, parts.time, parts.status]
    .filter((part) => part !== undefined && part !== "")
    .join(", ");
}

const timeFormats = new Map<string, Intl.DateTimeFormat>();
/** Hours and minutes in the locale's style. */
export function formatMessageTime(time: number, locale?: string): string {
  const id = locale ?? "";
  let format = timeFormats.get(id);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
    } catch {
      format = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
    }
    timeFormats.set(id, format);
  }
  try {
    return format.format(new Date(time));
  } catch {
    const date = new Date(time);
    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
}

// Markdown-lite ------------------------------------------------------------------------------

export type ChatInline = { text: string; bold?: boolean; italic?: boolean; code?: boolean; link?: string };
export type ChatBlock =
  | { type: "paragraph"; inlines: ChatInline[] }
  | { type: "bullet"; inlines: ChatInline[] }
  | { type: "code"; text: string };

const INLINE = /(\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|\*([^*\n]+)\*|_([^_\n]+)_)/g;
const BULLET = /^\s*[-*•]\s+(.*)$/;

/**
 * Inline runs of one line. Markers that are not closed yet stay literal text, so a streaming
 * reply never flips half a sentence into another style before its closing marker arrives.
 */
export function parseInline(line: string): ChatInline[] {
  const runs: ChatInline[] = [];
  let last = 0;
  for (const match of line.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) runs.push({ text: line.slice(last, start) });
    const [, , bold, boldAlt, code, linkText, link, italic, italicAlt] = match;
    if (bold !== undefined || boldAlt !== undefined) runs.push({ text: bold ?? boldAlt ?? "", bold: true });
    else if (code !== undefined) runs.push({ text: code, code: true });
    else if (linkText !== undefined) runs.push({ text: linkText, link });
    else runs.push({ text: italic ?? italicAlt ?? "", italic: true });
    last = start + match[0].length;
  }
  if (last < line.length) runs.push({ text: line.slice(last) });
  return runs.length > 0 ? runs : [{ text: "" }];
}

/**
 * Blocks of a markdown-lite message: paragraphs (consecutive lines join), bullet lines and
 * fenced code blocks. A fence that is still open runs to the end, as it does mid-stream.
 */
export function parseMarkdownLite(source: string): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ type: "paragraph", inlines: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trimStart().startsWith("```")) {
      flush();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").trimStart().startsWith("```")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      flush();
      blocks.push({ type: "bullet", inlines: parseInline(bullet[1] ?? "") });
      continue;
    }
    if (line.trim() === "") flush();
    else paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

/** The text without markers, for speech and the agent. */
export function plainText(source: string): string {
  return parseMarkdownLite(source)
    .map((block) => (block.type === "code" ? block.text : block.inlines.map((run) => run.text).join("")))
    .join("\n");
}

/** Whether a paragraph needs word-by-word runs, or reads as one text view. */
export function isPlain(inlines: readonly ChatInline[]): boolean {
  return inlines.every((run) => !run.bold && !run.italic && !run.code && run.link === undefined);
}

/**
 * Words of the runs with their style, for a wrapping row: the renderer's text has no styled
 * spans, so a formatted paragraph is laid out word by word. Spaces stay with the word before them.
 */
export function inlineWords(inlines: readonly ChatInline[]): ChatInline[] {
  const words: ChatInline[] = [];
  for (const run of inlines) {
    const pieces = run.text.match(/\S+\s*|\s+/g) ?? [];
    for (const piece of pieces) {
      const previous = words[words.length - 1];
      if (piece.trim() === "" && previous) {
        previous.text += piece;
        continue;
      }
      words.push({ ...run, text: piece });
    }
  }
  return words;
}
