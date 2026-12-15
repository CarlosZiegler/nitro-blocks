import { Surface, type SurfaceProps } from "../../src/components/surface";

const customStyles = {
  root: ({ tokens, variant, state }) => ({
    style: { opacity: variant === "tertiary" && state.shadow ? 0.9 : 1 },
    layout: { padding: tokens.spacing[state.padding] },
  }),
} satisfies SurfaceProps["styles"];

<Surface variant="secondary" shadow radius="sheet" padding="xl" styles={customStyles} />;
<Surface.Root variant="tertiary" />;

// @ts-expect-error Surface variants are the three elevations.
<Surface variant="glass" />;
// @ts-expect-error Radius is a token name.
<Surface radius={12} />;
// @ts-expect-error Padding is a spacing token.
<Surface padding="huge" />;
