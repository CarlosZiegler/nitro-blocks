import { Separator, type SeparatorProps } from "../../src/components/separator";

const customStyles = {
  root: ({ tokens, variant, state }) => ({
    style: { background: variant === "thick" ? tokens.colors.border : tokens.colors.separator },
    layout: { marginLeft: state.insetStart },
  }),
} satisfies SeparatorProps["styles"];

<Separator />;
<Separator.Root orientation="vertical" variant="thick" inset={8} styles={customStyles} />;
<Separator inset={{ start: 60 }} />;

// @ts-expect-error Orientation is horizontal or vertical.
<Separator orientation="diagonal" />;
// @ts-expect-error Variants are thin or thick.
<Separator variant="dashed" />;
// @ts-expect-error Insets are points, not tokens.
<Separator inset="lg" />;
// @ts-expect-error A separator has no content.
<Separator>Text</Separator>;
