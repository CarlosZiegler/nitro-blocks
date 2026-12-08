import { Badge, badgePrimitive, useBadgePart, type BadgeProps } from "../../src/components/badge";

const api = badgePrimitive.createApi();

const customStyles = {
  root: ({ tokens, variant, state }) => ({
    style: {
      background: state.intent === "danger" && variant === "solid" ? tokens.colors.danger : tokens.colors.surface,
    },
  }),
  label: ({ tokens, size }) => ({
    text: { color: tokens.colors.foreground, fontSize: size === "sm" ? 11 : 13 },
  }),
} satisfies BadgeProps["styles"];

<Badge.Root label="Live" intent="success" variant="soft" size="sm" dot api={api} styles={customStyles}>
  <Badge.Dot />
  <Badge.Label />
</Badge.Root>;

<Badge.Anchor>
  <Badge.Root count={3} intent="danger" variant="solid" size="lg" />
</Badge.Anchor>;

// @ts-expect-error Badge intents are default, accent, success, warning and danger.
<Badge.Root label="Live" intent="info" />;

// @ts-expect-error Badge variants are solid, soft and outline.
<Badge.Root label="Live" variant="primary" />;

// @ts-expect-error Badge supports sm, md and lg sizes only.
<Badge.Root label="Live" size="xl" />;

// @ts-expect-error Styles keys must be valid Badge parts.
<Badge.Root label="Live" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useBadgePart({ part: "dot" }, "dot");
  // @ts-expect-error Another family's part cannot attach to Badge.
  useBadgePart({ part: "editor" }, "dot");
}
