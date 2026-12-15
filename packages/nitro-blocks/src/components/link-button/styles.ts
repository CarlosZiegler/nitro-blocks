import { textStyle } from "../../theme/type-style";
import type { PartStyles, StyleContext } from "../../parts";
import type { TextVariant } from "../../theme/tokens";
import type { LinkButtonState } from "./primitive";

export type LinkButtonPart = "root" | "label" | "icon";
/** A link has one look: the theme's `link` color. */
export type LinkButtonVariant = "link";
export type LinkButtonSize = "sm" | "md" | "lg";
export type LinkButtonStyles = PartStyles<
  LinkButtonPart,
  LinkButtonVariant,
  LinkButtonSize,
  LinkButtonState
>;

export const linkTextVariant: Record<LinkButtonSize, TextVariant> = {
  sm: "subheadline",
  md: "body",
  lg: "title3",
};

export const linkButtonStyles: LinkButtonStyles = {
  root: ({ tokens, state }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.xxs },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  label: ({ tokens, size }) => {
    return { text: textStyle(tokens, linkTextVariant[size], tokens.colors.link, "medium") };
  },
  // The arrow sits a little smaller than the text, like Safari's external-link glyph.
  icon: ({ tokens, size }) => ({
    text: {
      color: tokens.colors.link,
      fontSize: Math.round(tokens.text[linkTextVariant[size]].fontSize * 0.75),
    },
  }),
};

export type LinkButtonStyleContext = StyleContext<LinkButtonVariant, LinkButtonSize, LinkButtonState>;
