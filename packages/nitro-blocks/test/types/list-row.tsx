import {
  ListGroup,
  ListRow,
  ListSection,
  useListRowPart,
  type ListRowProps,
  type ListSectionProps,
} from "../../src/components/list-row";

const rowStyles = {
  title: ({ tokens, variant, size, state }) => ({
    layout: { padding: size === "sm" ? tokens.spacing.sm : tokens.spacing.md },
    style: { opacity: state.disabled ? 0.5 : 1 },
    text: { color: variant === "danger" ? tokens.colors.danger : tokens.colors.foreground },
  }),
} satisfies ListRowProps["styles"];

const sectionStyles = {
  header: ({ tokens, variant, state }) => ({
    text: { color: variant === "transparent" || !state.inset ? tokens.colors.muted : tokens.colors.foreground },
  }),
} satisfies ListSectionProps["styles"];

<ListGroup.Root header="Network" footer="Nearby devices can see this phone." size="md" styles={sectionStyles} rowStyles={rowStyles}>
  <ListGroup.Item itemKey="wifi" label="Wi-Fi" detail="Office" icon="wifi" iconTint="accent" accessory="chevron" onPress={() => {}} />
  <ListGroup.Item itemKey="airplane" label="Airplane mode" icon="airplane" iconTint="warning">
    <ListGroup.Icon symbol="airplane" tint="warning" />
    <ListGroup.Content>
      <ListGroup.Title>Airplane mode</ListGroup.Title>
      <ListGroup.Description>Turns off radios</ListGroup.Description>
    </ListGroup.Content>
    <ListGroup.Trailing>Off</ListGroup.Trailing>
  </ListGroup.Item>
  <ListGroup.Item itemKey="light" label="Light" variant="choice" selected onSelect={() => {}} />
  <ListGroup.Item itemKey="delete" label="Delete account" variant="danger" onPress={() => {}} />
</ListGroup.Root>;

<ListSection.Root variant="transparent">
  <ListRow.Root itemKey="wifi" label="Wi-Fi" styles={rowStyles}>
    <ListRow.Title part="title">Wi-Fi</ListRow.Title>
    <ListRow.Detail>Office</ListRow.Detail>
    <ListRow.Chevron />
  </ListRow.Root>
</ListSection.Root>;

// @ts-expect-error Row variants name intent.
<ListRow.Root itemKey="wifi" label="Wi-Fi" variant="disclosure" />;
// @ts-expect-error Section variants are surface fills.
<ListSection.Root variant="grouped" />;
// @ts-expect-error Sizes follow the kit scale.
<ListRow.Root itemKey="wifi" label="Wi-Fi" size="regular" />;
// @ts-expect-error Accessories are a fixed set.
<ListRow.Root itemKey="wifi" label="Wi-Fi" accessory="info" />;
// @ts-expect-error Icon tints are intent colors.
<ListRow.Icon symbol="wifi" tint="purple" />;
// @ts-expect-error A row needs a stable key for agent identity.
<ListRow.Root label="Wi-Fi" />;
// @ts-expect-error Custom parts must belong to this family.
<ListRow.Title part="wrong">Wi-Fi</ListRow.Title>;
// @ts-expect-error Styles use the same named parts.
<ListRow.Root itemKey="wifi" label="Wi-Fi" styles={{ wrong: () => ({}) }} />;
// @ts-expect-error Section styles only cover section parts.
<ListSection.Root styles={{ title: () => ({}) }} />;
<ListRow.Root
  itemKey="wifi"
  label="Wi-Fi"
  // @ts-expect-error Nitro typography requires a numeric font size.
  styles={{ title: () => ({ text: { fontSize: "16px" } }) }}
/>;

function CustomPart() {
  useListRowPart({ part: "trailing" }, "title");
  // @ts-expect-error Another family's part cannot attach.
  useListRowPart({ part: "editor" }, "title");
}
