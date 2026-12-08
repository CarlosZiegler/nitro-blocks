import { Tabs, useTabsPart, type TabsProps } from "../../src/components/tabs";

const customStyles = {
  label: ({ tokens, variant, size, state }) => ({
    layout: { padding: size === "sm" ? tokens.spacing.sm : tokens.spacing.md },
    text: { color: variant === "underline" && state.selected ? tokens.colors.accent : tokens.colors.muted },
  }),
  tab: ({ tokens, state }) => ({ style: { opacity: state.disabled ? tokens.opacity.disabled : 1 } }),
} satisfies TabsProps["styles"];

const items = [
  { key: "overview", label: "Overview" },
  { key: "activity", label: "Activity", disabled: true },
] as const;

<Tabs.Root items={items} variant="glass" size="lg" scrollable label="Sections" styles={customStyles} defaultValue="overview">
  <Tabs.List>
    <Tabs.Tab tab={items[0]}>
      <Tabs.Label>Overview</Tabs.Label>
    </Tabs.Tab>
  </Tabs.List>
  <Tabs.Panel tab="overview">{null}</Tabs.Panel>
</Tabs.Root>;

<Tabs.Root items={items} value="overview" onValueChange={(value, details) => details.source === "agent" && value} />;

// @ts-expect-error Tabs variants are underline, pill or glass.
<Tabs.Root items={items} variant="fixed" />;
// @ts-expect-error Sizes follow the kit scale.
<Tabs.Root items={items} size="regular" />;
// @ts-expect-error Items need a label.
<Tabs.Root items={[{ key: "overview" }]} />;
// @ts-expect-error Tabs report one commit per change through onValueChange only.
<Tabs.Root items={items} onValueCommit={() => {}} />;
// @ts-expect-error Custom parts must belong to this family.
<Tabs.Panel part="wrong" tab="overview" />;
// @ts-expect-error Styles use the same named parts.
<Tabs.Root items={items} styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useTabsPart({ part: "indicator" }, "tab");
  // @ts-expect-error Another family's part cannot attach.
  useTabsPart({ part: "editor" }, "tab");
}
