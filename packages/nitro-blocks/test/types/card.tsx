import { Card, useCardPart, type CardProps } from "../../src/components/card";

const customStyles = {
  title: ({ tokens, variant, size, state }) => ({
    layout: { padding: size === "sm" ? tokens.spacing.sm : tokens.spacing.md },
    style: { opacity: state.disabled ? 0.5 : 1 },
    text: { color: variant === "outline" ? tokens.colors.foreground : tokens.colors.muted },
  }),
} satisfies CardProps["styles"];

<Card.Root variant="default" size="md" styles={customStyles}>
  <Card.Header>
    <Card.Title part="title">Weekly summary</Card.Title>
    <Card.Description>Twelve deliveries completed.</Card.Description>
  </Card.Header>
  <Card.Body>Next pickup at 9:00.</Card.Body>
  <Card.Footer>Updated just now</Card.Footer>
</Card.Root>;

<Card.Root variant="glass" title="Route" description="Six stops" />;
<Card.Root variant="outline" label="Open route" onPress={() => {}} disabled haptic="none" />;

// @ts-expect-error Card variants are explicit.
<Card.Root variant="elevated" />;
// @ts-expect-error Sizes follow the kit scale.
<Card.Root size="regular" />;
// @ts-expect-error A pressable card needs a spoken label.
<Card.Root onPress={() => {}} />;
// @ts-expect-error Custom parts must belong to this family.
<Card.Title part="wrong">Weekly summary</Card.Title>;
// @ts-expect-error Styles use the same named parts.
<Card.Root styles={{ wrong: () => ({}) }} />;
// @ts-expect-error The controller press takes a known source.
<Card.Root label="Open" onPress={() => {}} api={{ current: undefined, attach: (actions: { press(source: "robot"): "accepted" }) => () => {} }} />;

function CustomPart() {
  useCardPart({ part: "footer" }, "title");
  // @ts-expect-error Another family's part cannot attach.
  useCardPart({ part: "editor" }, "title");
}
