import {
  createContext,
  createRef,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createListDataSource,
  Image,
  List,
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
  type Animator,
  type ListItem,
  type ListRenderers,
  type SharedViewProps,
  type ViewRef,
} from "nitro-ui-renderer";
import { Avatar, type AvatarImageSourceProps } from "../avatar";
import { IconButton } from "../icon-button";
import { PressSurface } from "../pressable-feedback/press-surface";
import { Progress } from "../progress";
import { TextArea, textAreaPrimitive, type TextAreaProps } from "../text-area";
import { ScrollEdgesHost, type NativeScrollEdges } from "../../native/scroll/hosts";
import { Semantics, announce } from "../../native/semantics";
import type { AccessibilityAction } from "../../native/semantics/NativeSemanticsView.nitro";
import { createStyleResolver, usePartStyles, type NativePartStyle, type PartProps, type PartStyleResolver, type StyleContext } from "../../parts";
import { motionCurve, textStyle, useTheme, type Theme } from "../../theme";
import {
  chatMetrics,
  chatRows,
  formatMessageTime,
  inlineWords,
  isPlain,
  latestMessage,
  messageTime,
  parseMarkdownLite,
  plainText,
  sendableText,
  spokenMessage,
  unseenCount,
  type ChatBlock,
  type ChatInline,
  type ChatMessage,
  type ChatMessageRow,
  type ChatParticipant,
  type ChatRow,
  type ChatState,
} from "./primitive";
import { chatStyles, reactionTargetLayout, type ChatPart, type ChatSize, type ChatStyles, type ChatVariant } from "./styles";
import { startTypingDot } from "./typing-motion";
import { useChat, type ChatControl } from "./use-chat";

export type ChatProps = ChatControl &
  Pick<SharedViewProps, "layout"> & {
    /** Participant ids typing now. The person's own id is ignored. */
    typing?: readonly string[];
    /** Key of the first unread message: an unread divider goes above it. */
    unreadFrom?: string;
    /** Milliseconds within which consecutive messages from one sender group. Defaults to 5 minutes. */
    groupWindow?: number;
    /** Locale for message times. Defaults to the device locale. */
    locale?: string;
    /**
     * `auto` (default) keeps the composer above the keyboard and the home indicator: use it
     * when the chat reaches the bottom of the screen. `none` leaves both to the screen.
     */
    keyboardAvoidance?: "auto" | "none";
    /** Shows a send button that is dimmed while the draft is empty. Defaults to true. */
    composer?: boolean;
    styles?: ChatStyles;
    /** Custom anatomy: `Chat.Messages` and `Chat.Composer`. Defaults to both. */
    children?: ReactNode;
  };

type ChatStyleContext = StyleContext<ChatVariant, ChatSize, ChatState>;

type ChatInstance = {
  context: ChatStyleContext;
  style: PartStyleResolver<ChatPart>;
  /** A resolver for one message's state, cached by its flags. */
  styleFor(state: Partial<ChatState>): PartStyleResolver<ChatPart>;
  props: ChatProps;
  names: ReadonlyMap<string, ChatParticipant>;
  theme: Theme;
  draft: string;
  actions: ReturnType<typeof useChat>["actions"];
  edges: React.RefObject<NativeScrollEdges | null>;
  editor: ReturnType<typeof textAreaPrimitive.createApi>;
  atLatest: boolean;
  setAtLatest(value: boolean): void;
  unseen: number;
  setDraft(text: string): void;
};

const ChatContext = createContext<ChatInstance | undefined>(undefined);

function useChatInstance(name: string): ChatInstance {
  const instance = useContext(ChatContext);
  if (!instance) throw new Error(`Chat.${name} must be inside Chat.Root.`);
  return instance;
}

/** Resolve a part's style inside `Chat.Root`, for custom children. */
export function useChatPart(props: PartProps<ChatPart>, defaultPart: ChatPart) {
  const instance = useChatInstance("part");
  return instance.style(props.part ?? defaultPart);
}

// Markdown-lite ---------------------------------------------------------------------------------

function InlineRun({ run, base, theme }: { run: ChatInline; base: NativePartStyle["text"]; theme: Theme }) {
  const { tokens } = theme;
  if (run.code) {
    return (
      <View style={{ background: tokens.colors.surfaceTertiary, cornerRadius: 4 }} layout={{ paddingHorizontal: 3 }}>
        <Text {...textStyle(tokens, "subheadline", tokens.colors.foreground)}>{run.text}</Text>
      </View>
    );
  }
  return (
    <Text
      {...base}
      fontWeight={run.bold ? "semibold" : base?.fontWeight}
      color={run.link !== undefined ? tokens.colors.link : base?.color}
      // The renderer's text has no italic face: emphasis reads slightly lighter instead.
      style={run.italic ? { opacity: 0.75 } : undefined}
    >
      {run.text}
    </Text>
  );
}

function Paragraph({ inlines, base, theme }: { inlines: readonly ChatInline[]; base: NativePartStyle["text"]; theme: Theme }) {
  const words = useMemo(() => (isPlain(inlines) ? undefined : inlineWords(inlines)), [inlines]);
  if (!words) {
    return <Text {...base}>{inlines.map((run) => run.text).join("")}</Text>;
  }
  return (
    <View layout={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline" }}>
      {words.map((word, index) => (
        // Words have no identity of their own; their position is stable while text streams in.
        <InlineRun key={index} run={word} base={base} theme={theme} />
      ))}
    </View>
  );
}

/**
 * Message text, plain or markdown-lite: paragraphs, bullet lines, fenced code, bold, italic,
 * inline code and links. Plain paragraphs are one text view; formatted ones wrap word by word.
 */
const MessageContent = memo(function MessageContent({
  text,
  markdown = false,
  part,
}: {
  text: string;
  markdown?: boolean;
  part?: NativePartStyle;
}) {
  const theme = useTheme();
  const base = part?.text ?? textStyle(theme.tokens, "body");
  const blocks = useMemo<ChatBlock[]>(
    () => (markdown ? parseMarkdownLite(text) : [{ type: "paragraph", inlines: [{ text }] }]),
    [text, markdown],
  );
  return (
    <View layout={{ gap: theme.tokens.spacing.xs, ...part?.layout }} style={part?.style}>
      {blocks.map((block, index) => {
        // Blocks are positional: appending text only ever changes the last one.
        if (block.type === "code") {
          return (
            <View
              key={index}
              layout={{ padding: theme.tokens.spacing.sm }}
              style={{ background: theme.tokens.colors.surfaceTertiary, cornerRadius: theme.tokens.radius.sm }}
            >
              <Text {...textStyle(theme.tokens, "footnote", theme.tokens.colors.foreground)}>{block.text}</Text>
            </View>
          );
        }
        if (block.type === "bullet") {
          return (
            <View key={index} layout={{ flexDirection: "row", gap: theme.tokens.spacing.xs }}>
              <Text {...base}>•</Text>
              <View layout={{ flex: 1 }}>
                <Paragraph inlines={block.inlines} base={base} theme={theme} />
              </View>
            </View>
          );
        }
        return <Paragraph key={index} inlines={block.inlines} base={base} theme={theme} />;
      })}
    </View>
  );
});

export const MessageText = memo(function MessageText({
  text,
  markdown,
  color,
}: {
  text: string;
  markdown?: boolean;
  color?: string;
}) {
  const { tokens } = useTheme();
  const part = useMemo(() => ({ text: textStyle(tokens, "body", color) }), [tokens, color]);
  return <MessageContent text={text} markdown={markdown} part={part} />;
});

// Typing indicator ------------------------------------------------------------------------------

/**
 * Three dots that rise and brighten in turn. Each pulse is a native animation; a timer starts the
 * next cycle, so nothing runs per frame in JavaScript. Reduce Motion leaves the dots still.
 */
export function TypingDots({ color, reducedMotion }: { color: string; reducedMotion: boolean }) {
  const [dots] = useState(() => [createRef<ViewRef>(), createRef<ViewRef>(), createRef<ViewRef>()]);
  useLayoutEffect(() => {
    if (reducedMotion) {
      for (const { current: view } of dots) {
        if (!view) continue;
        view.setTranslation(0, 0, 0);
        view.opacity = 0.6;
      }
      return;
    }
    const stop = dots.map((dot, index) => startTypingDot(index, (raised, durationMs) => {
      const view = dot.current;
      if (!view) return;
      const animator = view.animate(durationMs / 1000, motionCurve(raised ? "easeOut" : "easeInOut"), () => {
        view.opacity = raised ? 1 : 0.4;
        view.setTranslation(0, raised ? -3 : 0, 0);
      });
      animator.startAnimation();
      return () => animator.stopAnimation(true);
    }));
    return () => stop.forEach((cancel) => cancel());
  }, [dots, reducedMotion]);
  return (
    <>
      {dots.map((dot, index) => (
        <View
          // Three fixed dots.
          key={index}
          ref={dot}
          layout={{ width: 7, height: 7 }}
          style={{ background: color, cornerRadius: 3.5, opacity: reducedMotion ? 0.6 : 0.4 }}
        />
      ))}
    </>
  );
}

function TypingCell({ authors }: { authors: readonly string[] }) {
  const instance = useChatInstance("TypingIndicator");
  const style = instance.style("typing");
  const names = authors.map((id) => instance.names.get(id)?.name ?? id);
  const first = instance.names.get(authors[0] ?? "");
  return (
    <Semantics label={instance.props.labels.typing(names)} role="text">
      <View
        style={{ scaleY: -1 }}
        layout={{ flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingTop: 12 }}
      >
        <Avatar.Root
          name={first?.name ?? names[0]}
          size={chatMetrics.avatar}
          decorative
          {...avatarSource(first)}
        />
        <View layout={style.layout} style={style.style}>
          <TypingDots color={(style.text?.color as string | undefined) ?? instance.theme.tokens.colors.muted} reducedMotion={instance.theme.reducedMotion} />
        </View>
      </View>
    </Semantics>
  );
}

/** A participant's avatar image with its cache key, or nothing for initials. */
function avatarSource(person: ChatParticipant | undefined): AvatarImageSourceProps {
  return person?.image !== undefined && person.sourceKey !== undefined
    ? { image: person.image, sourceKey: person.sourceKey }
    : {};
}

// Rows ------------------------------------------------------------------------------------------

function Attachments({ message, own }: { message: ChatMessage; own: boolean }) {
  const instance = useChatInstance("Attachment");
  const style = instance.styleFor({ own })("attachment");
  if (!message.attachments?.length) return null;
  return (
    <View layout={{ gap: 4 }}>
      {message.attachments.map((attachment) => {
        const width = chatMetrics.attachmentWidth;
        const height = Math.round(width / (attachment.aspectRatio ?? 4 / 3));
        return (
          <View key={attachment.key} layout={{ width, height, overflow: "hidden" }} style={style.style}>
            {attachment.image !== undefined ? (
              <Image image={attachment.image} resizeMode="cover" layout={{ width, height }} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Reactions({ message, own }: { message: ChatMessage; own: boolean }) {
  const instance = useChatInstance("Reactions");
  const style = instance.styleFor({ own });
  const row = style("reactions");
  const chip = style("reaction");
  if (!message.reactions?.length) return null;
  const { labels, onReact, disabled } = instance.props;
  return (
    <View layout={row.layout} style={row.style}>
      {message.reactions.map((reaction) => {
        const label = labels.reaction(reaction.emoji, reaction.count, reaction.mine ?? false);
        const style = reaction.mine
          ? { ...chip.style, background: instance.theme.tokens.colors.accentSoft, borderColor: instance.theme.tokens.colors.accent }
          : chip.style;
        const text = <Text {...chip.text}>{`${reaction.emoji} ${reaction.count}`}</Text>;
        return onReact ? (
          <PressSurface
            key={reaction.emoji}
            label={label}
            role="button"
            selected={reaction.mine}
            disabled={disabled}
            layout={reactionTargetLayout}
            surface={{ layout: chip.layout, style }}
            feedback="opacity"
            onPress={() => instance.actions.react(message.key, reaction.emoji, "user")}
          >
            {text}
          </PressSurface>
        ) : (
          <Semantics key={reaction.emoji} label={label} role="text" selected={reaction.mine} layout={chip.layout} style={style}>
            {text}
          </Semantics>
        );
      })}
    </View>
  );
}

const MessageCell = memo(function MessageCell({ row }: { row: ChatMessageRow }) {
  const instance = useChatInstance("Message");
  const { message, own, groupStart, groupEnd } = row;
  const failed = message.status === "failed";
  const style = instance.styleFor({ own, groupStart, groupEnd, failed });
  const { labels, locale } = instance.props as ChatProps;
  const person = instance.names.get(message.author);
  const sender = own ? labels.you : (person?.name ?? message.author);
  const time = formatMessageTime(messageTime(message), locale);
  const status = own && message.status ? labels.status[message.status] : undefined;
  const replyName = message.replyTo
    ? message.replyTo.author === instance.props.me
      ? labels.you
      : (instance.names.get(message.replyTo.author)?.name ?? message.replyTo.author)
    : undefined;
  const spoken = spokenMessage({
    sender,
    text: message.text,
    reply: message.replyTo && replyName ? labels.replyTo(replyName, plainText(message.replyTo.text)) : undefined,
    attachments: message.attachments?.map((attachment) => attachment.label),
    reactions: message.reactions?.map((reaction) => labels.reaction(reaction.emoji, reaction.count, reaction.mine ?? false)).join(", "),
    time,
    status,
  });
  // The bubble is one element, so its retry and reaction chips are offered as actions too.
  const { onRetry, onReact } = instance.props;
  const actions = useMemo<AccessibilityAction[]>(() => {
    const list: AccessibilityAction[] = [];
    if (failed && onRetry) list.push({ name: labels.retry, perform: () => instance.actions.retry(message.key, "user") });
    if (onReact)
      for (const reaction of message.reactions ?? [])
        list.push({
          name: labels.reaction(reaction.emoji, reaction.count, reaction.mine ?? false),
          perform: () => instance.actions.react(message.key, reaction.emoji, "user"),
        });
    return list;
  }, [failed, onRetry, onReact, instance.actions, labels, message.key, message.reactions]);
  const shell = style("message");
  const bubble = style("bubble");
  const text = style("text");
  const meta = style("meta");
  const reply = style("reply");
  const showAvatar = !own;
  const textColor = (text.text?.color as string | undefined) ?? instance.theme.tokens.colors.foreground;
  return (
    <View style={{ scaleY: -1 }}>
      <Semantics label={spoken} role="text" actions={actions} layout={shell.layout} style={shell.style}>
        {showAvatar ? (
          <View layout={{ width: chatMetrics.avatar }}>
            {groupEnd ? (
              <Avatar.Root
                name={sender}
                size={chatMetrics.avatar}
                decorative
                {...avatarSource(person)}
              />
            ) : null}
          </View>
        ) : null}
        {own && failed && instance.props.onRetry ? (
          <IconButton.Root
            icon="arrow.clockwise"
            label={labels.retry}
            variant="ghost"
            size="sm"
            agentId={`${message.key}:retry`}
            onPress={() => {
              instance.actions.retry(message.key, "user");
            }}
          />
        ) : null}
        <View layout={{ maxWidth: `${chatMetrics.bubbleWidth * 100}%`, gap: 4, alignItems: own ? "flex-end" : "flex-start" }}>
          <View layout={bubble.layout} style={bubble.style}>
            {message.replyTo ? (
              <View layout={reply.layout} style={reply.style}>
                <Text {...reply.text} fontWeight="semibold" numberOfLines={1}>
                  {replyName ?? ""}
                </Text>
                <Text {...reply.text} numberOfLines={2}>
                  {plainText(message.replyTo.text)}
                </Text>
              </View>
            ) : null}
            <Attachments message={message} own={own} />
            {message.text ? <MessageContent text={message.text} markdown={message.markdown} part={text} /> : null}
            {message.streaming ? <TypingDots color={textColor} reducedMotion={instance.theme.reducedMotion} /> : null}
          </View>
          <Reactions message={message} own={own} />
          {groupEnd || failed ? (
            <View layout={meta.layout} style={meta.style}>
              <Text {...meta.text}>{status ? `${time} · ${status}` : time}</Text>
            </View>
          ) : null}
        </View>
      </Semantics>
    </View>
  );
});

function SeparatorCell({ time }: { time: number }) {
  const instance = useChatInstance("Separator");
  const style = instance.style("separator");
  const label = instance.props.labels.day(new Date(time));
  return (
    <View style={{ scaleY: -1 }}>
      <Semantics label={label} heading role="text" layout={style.layout} style={style.style}>
        <Text {...style.text}>{label}</Text>
      </Semantics>
    </View>
  );
}

function UnreadCell() {
  const instance = useChatInstance("Unread");
  const style = instance.style("unread");
  const label = instance.props.labels.unread;
  return (
    <View style={{ scaleY: -1 }}>
      <Semantics label={label} heading role="text" layout={style.layout}>
        <View layout={{ flex: 1, height: 1 }} style={style.style} />
        <Text {...style.text}>{label}</Text>
        <View layout={{ flex: 1, height: 1 }} style={style.style} />
      </Semantics>
    </View>
  );
}

function LoaderCell() {
  const instance = useChatInstance("Loader");
  return (
    <View style={{ scaleY: -1 }} layout={{ alignItems: "center", padding: 12 }}>
      <Progress.Root label={instance.props.labels.loadingOlder} variant="spinner" size="sm" />
    </View>
  );
}

type Items = {
  message: ChatMessageRow;
  separator: { time: number };
  unread: Record<string, never>;
  typing: { authors: readonly string[] };
  loader: Record<string, never>;
};

const renderers: ListRenderers<Items> = {
  message: ({ item }) => <MessageCell row={item.data} />,
  separator: ({ item }) => <SeparatorCell time={item.data.time} />,
  unread: () => <UnreadCell />,
  typing: ({ item }) => <TypingCell authors={item.data.authors} />,
  loader: () => <LoaderCell />,
};

function toItem(row: ChatRow): ListItem<Items> {
  switch (row.type) {
    case "message":
      return { type: "message", key: row.key, data: row };
    case "separator":
      return { type: "separator", key: row.key, data: { time: row.time } };
    case "typing":
      return { type: "typing", key: row.key, data: { authors: row.authors } };
    case "unread":
      return { type: "unread", key: row.key, data: {} };
    default:
      return { type: "loader", key: row.key, data: {} };
  }
}

const sameAuthors = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((author, index) => author === b[index]);

/** The floating button back to the newest message. It springs in and out natively. */
function JumpButton() {
  const instance = useChatInstance("Jump");
  const ref = useRef<ViewRef>(null);
  const visible = !instance.atLatest;
  const shown = useRef<boolean | undefined>(undefined);
  const running = useRef<Animator | undefined>(undefined);
  const { theme } = instance;
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view || shown.current === visible) return;
    const apply = () => {
      view.opacity = visible ? 1 : 0;
      view.setScale(visible ? 1 : 0.6, visible ? 1 : 0.6, 1);
    };
    // A new state interrupts the running spring where it is.
    running.current?.stopAnimation(true);
    running.current = undefined;
    const first = shown.current === undefined;
    shown.current = visible;
    if (first || theme.reducedMotion) apply();
    else {
      const spring = visible ? theme.tokens.motion.spring.bouncy : theme.tokens.motion.spring.snappy;
      running.current = view.animateSpring(spring.duration, spring.dampingRatio, apply);
      running.current.startAnimation();
    }
  }, [visible, theme]);
  useLayoutEffect(() => () => running.current?.stopAnimation(true), []);
  const style = instance.style("jump");
  const { labels } = instance.props;
  return (
    <View
      ref={ref}
      layout={style.layout}
      style={style.style}
      isUserInteractionEnabled={visible}
    >
      <Semantics accessibilityHidden={!visible} layout={{ alignItems: "center" }}>
        <IconButton.Root
          icon="arrow.down"
          label={labels.jumpToLatest}
          hint={instance.unseen > 0 ? labels.newMessages(instance.unseen) : undefined}
          variant="glass"
          size="md"
          onPress={() => {
            instance.actions.scrollToLatest("user");
          }}
        />
        {instance.unseen > 0 ? (
          <View
            isUserInteractionEnabled={false}
            layout={{ position: "absolute", top: -6, right: -6, minWidth: 20, height: 20, paddingHorizontal: 5, alignItems: "center", justifyContent: "center" }}
            style={{ background: theme.tokens.colors.accent, cornerRadius: 10 }}
          >
            <Text {...textStyle(theme.tokens, "caption2", theme.tokens.colors.accentForeground)} fontWeight="semibold">
              {String(instance.unseen)}
            </Text>
          </View>
        ) : null}
      </Semantics>
    </View>
  );
}

/**
 * The message list: an inverted, recycled native list. Older messages join the end of the data,
 * at the top of the screen, so loading them never moves what the person reads.
 */
function Messages(props: PartProps<ChatPart>) {
  const instance = useChatInstance("Messages");
  const { props: chat, theme } = instance;
  const style = instance.style(props.part ?? "list");
  const [source] = useState(() =>
    createListDataSource<Items>({
      isContentEqualByType: {
        message: (a, b) =>
          a.data.message === b.data.message && a.data.groupStart === b.data.groupStart && a.data.groupEnd === b.data.groupEnd,
        separator: (a, b) => a.data.time === b.data.time,
        unread: () => true,
        typing: (a, b) => sameAuthors(a.data.authors, b.data.authors),
        loader: () => true,
      },
    }),
  );
  const rows = useMemo(
    () =>
      chatRows(chat.messages, {
        me: chat.me,
        unreadFrom: chat.unreadFrom,
        typing: chat.typing,
        loadingOlder: chat.loadingOlder,
        groupWindow: chat.groupWindow,
      }),
    [chat.messages, chat.me, chat.unreadFrom, chat.typing, chat.loadingOlder, chat.groupWindow],
  );
  const mounted = useRef(false);
  useLayoutEffect(() => {
    // A new message slides in; streaming text only rebinds its own cell.
    source.replaceData(rows.map(toItem), mounted.current && !theme.reducedMotion);
    mounted.current = true;
  }, [source, rows, theme.reducedMotion]);

  const older = useRef({ hasOlder: chat.hasOlder, loadingOlder: chat.loadingOlder, onLoadOlder: chat.onLoadOlder });
  useLayoutEffect(() => {
    older.current = { hasOlder: chat.hasOlder, loadingOlder: chat.loadingOlder, onLoadOlder: chat.onLoadOlder };
  });
  const { setAtLatest } = instance;
  const onEdgesChange = useCallback(
    (nearLatest: boolean, nearOldest: boolean) => {
      setAtLatest(nearLatest);
      const { hasOlder, loadingOlder, onLoadOlder } = older.current;
      if (nearOldest && hasOlder && !loadingOlder) onLoadOlder?.();
    },
    [setAtLatest],
  );
  return (
    <View layout={{ flex: 1, ...style.layout }} style={style.style}>
      <ScrollEdgesHost
        ref={instance.edges}
        layout={{ flex: 1 }}
        inverted
        keyboardDismiss="interactive"
        startThreshold={chatMetrics.latestThreshold}
        endThreshold={chatMetrics.olderThreshold}
        onEdgesChange={onEdgesChange}
      >
        <List
          dataSource={source}
          renderers={renderers}
          estimatedItemSize={64}
          contentPadding={{ top: theme.tokens.spacing.md, bottom: theme.tokens.spacing.lg }}
          layout={{ flex: 1 }}
        />
      </ScrollEdgesHost>
      <JumpButton />
    </View>
  );
}

/** The send button grows to full size and the accent color when the draft has text. */
function SendButton({ canSend }: { canSend: boolean }) {
  const instance = useChatInstance("Send");
  const ref = useRef<ViewRef>(null);
  const shown = useRef<boolean | undefined>(undefined);
  const running = useRef<Animator | undefined>(undefined);
  const { theme } = instance;
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view || shown.current === canSend) return;
    const first = shown.current === undefined;
    shown.current = canSend;
    const apply = () => view.setScale(canSend ? 1 : 0.86, canSend ? 1 : 0.86, 1);
    running.current?.stopAnimation(true);
    running.current = undefined;
    if (first || theme.reducedMotion) apply();
    else {
      const { duration, dampingRatio } = theme.tokens.motion.spring.bouncy;
      running.current = view.animateSpring(duration, dampingRatio, apply);
      running.current.startAnimation();
    }
  }, [canSend, theme]);
  useLayoutEffect(() => () => running.current?.stopAnimation(true), []);
  const style = instance.style("send");
  return (
    <View ref={ref} layout={style.layout} style={style.style}>
      <IconButton.Root
        icon="arrow.up"
        label={instance.props.labels.send}
        variant={canSend ? "primary" : "secondary"}
        shape="circle"
        size="md"
        haptic="light"
        disabled={!canSend || instance.props.disabled}
        onPress={() => {
          instance.actions.send(undefined, "user");
        }}
      />
    </View>
  );
}

const composerFieldStyles: TextAreaProps["styles"] = {
  root: () => ({ layout: { flex: 1, gap: 0 } }),
  editor: ({ tokens }) => ({
    layout: { minHeight: 40, paddingVertical: 8, paddingHorizontal: 14 },
    style: { cornerRadius: 20, cornerCurve: "continuous" },
    text: textStyle(tokens, "body"),
  }),
};

/** The message field with the attachment and send buttons, kept above the keyboard. */
function Composer(props: PartProps<ChatPart>) {
  const instance = useChatInstance("Composer");
  const { props: chat } = instance;
  const keyboard = useKeyboardInset();
  const insets = useSafeAreaInsets();
  const style = instance.styleFor({ canSend: sendableText(instance.draft) !== undefined })(props.part ?? "composer");
  const avoid = (chat.keyboardAvoidance ?? "auto") === "auto";
  // The keyboard inset already leaves out the safe area it covers too.
  const bottom = avoid ? (keyboard > 0 ? keyboard + insets.bottom : insets.bottom) : 0;
  const canSend = sendableText(instance.draft) !== undefined && !chat.disabled;
  return (
    <View
      layout={{ ...style.layout, paddingBottom: ((style.layout?.paddingBottom as number | undefined) ?? 8) + bottom }}
      style={style.style}
    >
      {chat.onAttach ? (
        <IconButton.Root
          icon="plus"
          label={chat.labels.attach}
          variant="ghost"
          size="md"
          disabled={chat.disabled}
          onPress={(details) => chat.onAttach?.(details)}
        />
      ) : null}
      <TextArea.Root
        label={chat.labels.composer}
        placeholder={chat.labels.placeholder}
        value={instance.draft}
        onValueChange={(next, details) => {
          instance.actions.setDraft(next, details.source);
        }}
        resize="growing"
        minRows={1}
        maxRows={5}
        disabled={chat.disabled}
        api={instance.editor}
        styles={composerFieldStyles}
      >
        <TextArea.Editor />
      </TextArea.Root>
      <SendButton canSend={canSend} />
    </View>
  );
}

/**
 * A conversation: an inverted recycled message list with grouping, status, reactions, replies,
 * attachments, typing and streaming replies, and a composer that stays above the keyboard.
 */
function Root(props: ChatProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const edges = useRef<NativeScrollEdges>(null);
  const [editor] = useState(textAreaPrimitive.createApi);
  const view = useMemo(
    () => ({
      scrollToLatest: () => edges.current?.scrollToStart(!theme.reducedMotion),
      focus: () => editor.current?.focus("api") === "accepted",
    }),
    [editor, theme.reducedMotion],
  );
  const { actions, draft } = useChat(props, view);
  const [atLatest, setAtLatest] = useState(true);

  // Messages from others that arrived while the person read older ones.
  const newest = latestMessage(props.messages);
  const [seenKey, setSeenKey] = useState(newest?.key);
  useLayoutEffect(() => {
    if (atLatest && newest?.key !== seenKey) setSeenKey(newest?.key);
  }, [atLatest, newest?.key, seenKey]);
  const unseen = atLatest ? 0 : unseenCount(props.messages, seenKey, props.me);

  const names = useMemo(() => new Map(props.participants.map((person) => [person.id, person])), [props.participants]);

  // A finished message from someone else is announced once: on arrival, or when its stream ends.
  const announced = useRef<string | undefined>(newest && !newest.streaming ? newest.key : undefined);
  useEffect(() => {
    if (!newest || newest.streaming || newest.author === props.me || announced.current === newest.key) return;
    announced.current = newest.key;
    const name = names.get(newest.author)?.name ?? newest.author;
    announce(props.labels.incoming(name, plainText(newest.text)));
  }, [newest, props.me, props.labels, names]);

  const disabled = props.disabled ?? false;
  const canSend = sendableText(draft) !== undefined;
  const { context, style } = usePartStyles<ChatPart, ChatVariant, ChatSize, ChatState>(
    tokens,
    "default",
    "md",
    { own: false, groupStart: false, groupEnd: false, failed: false, canSend, disabled },
    chatStyles,
    props.styles,
    "chat",
  );
  const styleFor = useMemo(() => {
    const cache = new Map<string, PartStyleResolver<ChatPart>>();
    return (state: Partial<ChatState>) => {
      const id = `${state.own ? 1 : 0}${state.groupStart ? 1 : 0}${state.groupEnd ? 1 : 0}${state.failed ? 1 : 0}${state.canSend ? 1 : 0}`;
      let resolver = cache.get(id);
      if (!resolver) {
        const scoped = { ...context, state: { ...context.state, ...state } };
        resolver = createStyleResolver<ChatPart, ChatVariant, ChatSize, ChatState>(
          scoped,
          chatStyles,
          props.styles,
          "chat",
        );
        cache.set(id, resolver);
      }
      return resolver;
    };
  }, [context, props.styles]);

  const setDraft = useCallback((text: string) => actions.setDraft(text, "user"), [actions]);
  const instance = useMemo<ChatInstance>(
    () => ({
      context,
      style,
      styleFor,
      props,
      names,
      theme,
      draft,
      actions,
      edges,
      editor,
      atLatest,
      setAtLatest,
      unseen,
      setDraft,
    }),
    [context, style, styleFor, props, names, theme, draft, actions, editor, atLatest, unseen, setDraft],
  );
  const root = style("root");
  return (
    <ChatContext.Provider value={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children ?? (
          <>
            <Messages />
            {props.composer === false ? null : <Composer />}
          </>
        )}
      </View>
    </ChatContext.Provider>
  );
}

export { Composer, Messages, Root };
