import { Text, type TextProps } from "../../src/components/text";

const customStyles = {
  root: ({ tokens, variant, state }) => ({
    text: { color: state.color === "danger" ? tokens.colors.danger : tokens.colors.foreground },
    layout: { paddingTop: variant === "largeTitle" ? tokens.spacing.sm : 0 },
  }),
} satisfies TextProps["styles"];

<Text variant="title2" heading>
  Weekly summary
</Text>;
<Text.Root variant="footnote" color="muted" weight="semibold" align="center" numberOfLines={2} styles={customStyles}>
  Updated just now
</Text.Root>;
<Text color="accentSoftForeground">Token color</Text>;

// @ts-expect-error Variants come from the type scale.
<Text variant="huge">Too big</Text>;
// @ts-expect-error Colors are semantic tokens, not raw values.
<Text color="#FF0000">Red</Text>;
// @ts-expect-error Weights follow the system font weights.
<Text weight="black">Heavy</Text>;
// @ts-expect-error Styles use the family's single part.
<Text styles={{ label: () => ({}) }}>Wrong part</Text>;
