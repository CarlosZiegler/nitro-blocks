import type { PartStyles } from "../../parts";
import { textStyle } from "../../theme";
import type { ChatState, chatPrimitive } from "./primitive";

export type ChatPart = (typeof chatPrimitive.parts)[number];
/** One look today; the variant slot keeps the style signature shared with other families. */
export type ChatVariant = "default";
export type ChatSize = "md";
export type ChatStyles = PartStyles<ChatPart, ChatVariant, ChatSize, ChatState>;

export const reactionTargetLayout = {
  minWidth: 44,
  minHeight: 44,
  alignItems: "center",
  justifyContent: "center",
} as const;

export const chatStyles: ChatStyles = {
  root: ({ tokens }) => ({ layout: { flex: 1 }, style: { background: tokens.colors.background } }),
  list: () => ({ layout: { flex: 1 } }),
  message: ({ tokens, state }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: state.own ? "flex-end" : "flex-start",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.md,
      paddingTop: state.groupStart ? tokens.spacing.md : tokens.spacing.xxs,
    },
  }),
  bubble: ({ tokens, state }) => ({
    layout: { paddingHorizontal: 14, paddingVertical: 9, gap: tokens.spacing.xs },
    style: {
      background: state.failed
        ? tokens.colors.dangerSoft
        : state.own
          ? tokens.colors.accent
          : tokens.colors.surfaceSecondary,
      cornerRadius: 18,
      cornerCurve: "continuous",
    },
  }),
  text: ({ tokens, state }) => ({
    text: textStyle(
      tokens,
      "body",
      state.failed ? tokens.colors.dangerSoftForeground : state.own ? tokens.colors.accentForeground : tokens.colors.foreground,
    ),
  }),
  meta: ({ tokens, state }) => ({
    layout: { flexDirection: "row", gap: tokens.spacing.xs, alignSelf: state.own ? "flex-end" : "flex-start", paddingHorizontal: 4 },
    text: textStyle(tokens, "caption1", state.failed ? tokens.colors.danger : tokens.colors.muted),
  }),
  avatar: () => ({}),
  reply: ({ tokens, state }) => ({
    layout: { borderLeftWidth: 3, paddingLeft: tokens.spacing.sm, gap: 1 },
    style: { borderColor: state.own ? tokens.colors.accentForeground : tokens.colors.accent, opacity: 0.85 },
    text: textStyle(tokens, "footnote", state.own ? tokens.colors.accentForeground : tokens.colors.foreground),
  }),
  reactions: ({ tokens, state }) => ({
    layout: { flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.xs, alignSelf: state.own ? "flex-end" : "flex-start" },
  }),
  reaction: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: tokens.spacing.sm, minHeight: 28, borderWidth: 1 },
    style: { background: tokens.colors.surface, borderColor: tokens.colors.separator, cornerRadius: 14 },
    text: textStyle(tokens, "footnote"),
  }),
  attachment: ({ tokens }) => ({
    style: { cornerRadius: tokens.radius.md, cornerCurve: "continuous", background: tokens.colors.surfaceTertiary },
  }),
  separator: ({ tokens }) => ({
    layout: { alignItems: "center", paddingTop: tokens.spacing.lg, paddingBottom: tokens.spacing.xs },
    text: { ...textStyle(tokens, "caption1", tokens.colors.muted), fontWeight: "semibold" },
  }),
  unread: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm, paddingHorizontal: tokens.spacing.md, paddingTop: tokens.spacing.md },
    style: { background: tokens.colors.accent },
    text: { ...textStyle(tokens, "caption1", tokens.colors.accent), fontWeight: "semibold" },
  }),
  typing: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, height: 36 },
    style: { background: tokens.colors.surfaceSecondary, cornerRadius: 18, cornerCurve: "continuous" },
    text: { color: tokens.colors.muted },
  }),
  composer: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: tokens.spacing.xs,
      paddingHorizontal: tokens.spacing.sm,
      paddingTop: tokens.spacing.sm,
      paddingBottom: tokens.spacing.sm,
      borderTopWidth: 1,
    },
    style: { background: tokens.colors.background, borderColor: tokens.colors.separator },
  }),
  input: () => ({ layout: { flex: 1 } }),
  send: () => ({}),
  jump: ({ tokens }) => ({
    layout: { position: "absolute", right: tokens.spacing.md, bottom: tokens.spacing.md },
  }),
};
