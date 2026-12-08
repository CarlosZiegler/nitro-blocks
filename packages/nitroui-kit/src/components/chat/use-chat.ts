import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, noArgs, useAgentControl, type AgentAction } from "../../agent";
import {
  activate,
  useSettleChange,
  type ActionDetails,
  type ActionStatus,
  type Controller,
} from "../../core";
import { createValueStore, useValueSnapshot } from "../../core/value-store";
import {
  plainText,
  sendableText,
  type ChatActions,
  type ChatMessage,
  type ChatMessageStatus,
  type ChatParticipant,
} from "./primitive";

/**
 * The words the chat speaks and shows. They come from the app's string catalog in the person's
 * language: the kit ships no English defaults.
 */
export type ChatLabels = {
  /** Name of the message field, e.g. "Message". */
  composer: string;
  placeholder?: string;
  send: string;
  attach: string;
  /** Name of the floating button that returns to the newest message. */
  jumpToLatest: string;
  /** Spoken value of that button with new messages below, e.g. "3 new messages". */
  newMessages(count: number): string;
  /** The divider above the first unread message. */
  unread: string;
  /** e.g. "Ada is typing". */
  typing(names: readonly string[]): string;
  /** Spoken name of the person's own messages, e.g. "You". */
  you: string;
  status: Record<ChatMessageStatus, string>;
  retry: string;
  /** Spoken before a quote, e.g. "Replying to Ada: …". */
  replyTo(name: string, text: string): string;
  /** A reaction chip's name, e.g. "Thumbs up, 2, including you". */
  reaction(emoji: string, count: number, mine: boolean): string;
  /** A date separator, e.g. "Today" or "Monday, 3 March". */
  day(date: Date): string;
  /** Spoken while older messages load. */
  loadingOlder: string;
  /** Announced when a message from someone else arrives, e.g. "Ada: See you at 5". */
  incoming(name: string, text: string): string;
  /** The prompt an agent's `send` waits for a person to approve. */
  confirmSend: { message(text: string): string; approve: string; cancel: string };
};

export type ChatControl = {
  /** The conversation's spoken and agent name, e.g. the other person's name. */
  label: string;
  labels: ChatLabels;
  /** Chronological: the newest message last. */
  messages: readonly ChatMessage[];
  /** The person's own participant id. */
  me: string;
  participants: readonly ChatParticipant[];
  disabled?: boolean;
  draft?: string;
  defaultDraft?: string;
  onDraftChange?(draft: string, details: ActionDetails): void;
  /** The person (or the agent, after approval) sends text. The draft clears on acceptance. */
  onSend?(text: string, details: ActionDetails): void;
  onRetry?(message: ChatMessage, details: ActionDetails): void;
  /** A reaction chip toggles. Without it reactions are read-only. */
  onReact?(message: ChatMessage, emoji: string, details: ActionDetails): void;
  /** Shows the attachment button. */
  onAttach?(details: ActionDetails): void;
  hasOlder?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?(): void;
  api?: Controller<ChatActions>;
  agentId?: string;
};

function isText(input: unknown): input is { text: string } {
  return typeof input === "object" && input !== null && typeof (input as { text?: unknown }).text === "string";
}
function isOptionalText(input: unknown): input is { text?: string } | undefined {
  return input === undefined || (typeof input === "object" && input !== null && ["string", "undefined"].includes(typeof (input as { text?: unknown }).text));
}
function isKey(input: unknown): input is { key: string } {
  return typeof input === "object" && input !== null && typeof (input as { key?: unknown }).key === "string";
}
function isReaction(input: unknown): input is { key: string; emoji: string } {
  return isKey(input) && typeof (input as { emoji?: unknown }).emoji === "string";
}

export type ChatViewHandle = {
  scrollToLatest(): void;
  focus(): boolean;
};

/**
 * The chat's actions over the latest props, without React: the draft (controlled or not),
 * sending, retry, reactions and loading older messages. The component, `api` and the agent
 * share it, and the tests drive it directly.
 */
export function createChatModel(read: () => ChatControl, view: ChatViewHandle) {
  const draftStore = createValueStore<string>(
    () => ({
      value: read().draft,
      defaultValue: read().defaultDraft ?? "",
      disabled: read().disabled,
      onValueChange: read().onDraftChange,
    }),
    "",
  );
  const find = (key: string) => read().messages.find((message) => message.key === key);
  const actions: ChatActions = {
    scrollToLatest: () => {
      view.scrollToLatest();
      return "accepted";
    },
    send: (text, source = "api"): ActionStatus => {
      const body = sendableText(text ?? draftStore.get());
      if (!body) return "unavailable";
      const handler = read().onSend;
      const status = activate(read().disabled ?? false, source, handler && ((details) => handler(body, details)));
      if (status !== "accepted") return status;
      if (text === undefined) draftStore.change("", source);
      view.scrollToLatest();
      return status;
    },
    retry: (key, source = "api"): ActionStatus => {
      const message = find(key);
      if (!message || message.status !== "failed") return "unavailable";
      const handler = read().onRetry;
      return activate(read().disabled ?? false, source, handler && ((details) => handler(message, details)));
    },
    setDraft: (text, source = "api") => draftStore.change(text, source),
    focusComposer: () => {
      if (read().disabled) return "disabled";
      return view.focus() ? "accepted" : "unavailable";
    },
    loadOlder: (): ActionStatus => {
      const { hasOlder, loadingOlder, onLoadOlder } = read();
      if (!hasOlder || loadingOlder || !onLoadOlder) return "unavailable";
      onLoadOlder();
      return "accepted";
    },
    react: (key, emoji, source = "api"): ActionStatus => {
      const message = find(key);
      if (!message) return "unavailable";
      const handler = read().onReact;
      return activate(read().disabled ?? false, source, handler && ((details) => handler(message, emoji, details)));
    },
  };
  const agentSend: AgentAction = {
    // Both callbacks run synchronously before the registry opens the prompt.
    confirm(input) {
      if (!isOptionalText(input)) return undefined;
      const { confirmSend } = read().labels;
      const text = sendableText(input?.text ?? draftStore.get()) ?? "";
      return { message: confirmSend.message(text), approveLabel: confirmSend.approve, cancelLabel: confirmSend.cancel };
    },
    prepare(input) {
      if (!isOptionalText(input)) return undefined;
      const text = input?.text;
      const draft = draftStore.get();
      return () => {
        if (text === undefined && draftStore.get() !== draft) return "refused";
        return actions.send(text, "agent");
      };
    },
  };
  return { actions, draftStore, agentSend };
}

/**
 * Draft, sending, retry, reactions, controller and agent registration of a chat. A tap, a
 * VoiceOver action, `api` and the agent call the same actions with their source.
 */
export function useChat(control: ChatControl, view: ChatViewHandle) {
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  const settle = useSettleChange();
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  });
  const [model] = useState(() =>
    createChatModel(() => latest.current, {
      scrollToLatest: () => viewRef.current.scrollToLatest(),
      focus: () => viewRef.current.focus(),
    }),
  );
  const { actions, draftStore, agentSend } = model;
  const localDraft = useValueSnapshot(draftStore.snapshot);
  const draft = control.draft ?? localDraft;

  useLayoutEffect(() => control.api?.attach(actions), [control.api, actions]);

  const agentActions = useMemo(() => {
    return {
      setDraft: action(isText, ({ text }, source) => settle(actions.setDraft(text, source), text, () => draftStore.get())),
      // Sending speaks for the person: the agent's send waits for their approval.
      send: agentSend,
      retry: action(isKey, ({ key }, source) => actions.retry(key, source)),
      react: action(isReaction, ({ key, emoji }, source) => actions.react(key, emoji, source)),
      scrollToLatest: action(noArgs, (_, source) => actions.scrollToLatest(source)),
      loadOlder: action(noArgs, (_, source) => actions.loadOlder(source)),
      focusComposer: action(noArgs, (_, source) => actions.focusComposer(source)),
    };
  }, [actions, agentSend, settle, draftStore]);

  useAgentControl(control.agentId, {
    component: "Chat",
    role: "log",
    get name() {
      return latest.current.label;
    },
    get value() {
      return draftStore.get();
    },
    get state() {
      return { disabled: latest.current.disabled ?? false };
    },
    get text() {
      const { messages } = latest.current;
      const last = messages[messages.length - 1];
      return last ? plainText(last.text) : undefined;
    },
    get options() {
      const { messages, participants, me, labels } = latest.current;
      const names = new Map(participants.map((person) => [person.id, person.name]));
      // The newest messages, capped so a long conversation keeps snapshots small.
      return messages.slice(-50).map((message) => ({
        key: message.key,
        name: `${message.author === me ? labels.you : (names.get(message.author) ?? message.author)}: ${plainText(message.text)}`,
      }));
    },
    actions: agentActions,
  });

  return { actions, draft, draftStore };
}
