import { Composer, Messages, MessageText, Root, TypingDots, useChatPart } from "./chat";

/** The Chat family: an inverted recycled message list and a composer that stays above the keyboard. */
export const Chat = { Root, Messages, Composer, MessageText, TypingDots };

export { useChatPart };
export { createChatModel } from "./use-chat";
export type { ChatProps } from "./chat";
export type { ChatControl, ChatLabels, ChatViewHandle } from "./use-chat";
export { chatStyles } from "./styles";
export type { ChatPart, ChatSize, ChatStyles, ChatVariant } from "./styles";
export {
  chatMetrics,
  chatPrimitive,
  chatRows,
  dayKey,
  formatMessageTime,
  inlineWords,
  isPlain,
  latestMessage,
  messageTime,
  parseInline,
  parseMarkdownLite,
  plainText,
  sendableText,
  spokenMessage,
  unseenCount,
} from "./primitive";
export type {
  ChatActions,
  ChatAttachment,
  ChatBlock,
  ChatInline,
  ChatMessage,
  ChatMessageRow,
  ChatMessageStatus,
  ChatParticipant,
  ChatReaction,
  ChatRow,
  ChatRowOptions,
  ChatState,
} from "./primitive";
