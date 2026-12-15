import { Text } from "nitro-ui-renderer";
import { ScrollShadow, type ScrollShadowProps } from "../../src/components/scroll-shadow";

const customStyles = {
  content: ({ tokens, variant, state }) => ({
    layout: { gap: variant === "horizontal" ? tokens.spacing.sm : tokens.spacing.md },
    style: { opacity: state.visibility === "never" ? 1 : 1 },
  }),
} satisfies ScrollShadowProps["styles"];

<ScrollShadow layout={{ height: 240 }} size={32} visibility="auto" styles={customStyles}>
  <Text>Rows</Text>
</ScrollShadow>;
<ScrollShadow.Root orientation="horizontal" visibility="always" showsIndicator={false} />;

// @ts-expect-error Orientation is vertical or horizontal.
<ScrollShadow orientation="both" />;
// @ts-expect-error Visibility is auto, always or never.
<ScrollShadow visibility="hover" />;
// @ts-expect-error The fade size is a number of points.
<ScrollShadow size="md" />;
// @ts-expect-error Styles use the same named parts.
<ScrollShadow styles={{ wrong: () => ({}) }} />;
