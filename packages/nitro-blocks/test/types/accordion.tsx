import { Text } from "nitro-ui-renderer";
import { createController } from "../../src/core";
import {
  Accordion,
  useAccordionPart,
  type AccordionActions,
  type AccordionProps,
} from "../../src/components/accordion";

const customStyles = {
  title: ({ tokens, variant, size, state }) => ({
    text: { color: state.expanded ? tokens.colors.accent : tokens.colors.foreground },
    layout: { padding: size === "sm" && variant === "splitted" ? tokens.spacing.xs : 0 },
  }),
} satisfies AccordionProps["styles"];

const api = createController<AccordionActions>();

<Accordion.Root
  selectionMode="multiple"
  defaultValue={["shipping"]}
  variant="surface"
  size="lg"
  label="Order details"
  styles={customStyles}
  api={api}
  expandedLabel="Expanded"
  collapsedLabel="Collapsed"
>
  <Accordion.Item itemKey="shipping">
    <Accordion.Trigger description="Arrives Friday">Shipping</Accordion.Trigger>
    <Accordion.Content>
      <Text>Two to four days.</Text>
    </Accordion.Content>
  </Accordion.Item>
  <Accordion.Item itemKey="returns" disabled>
    <Accordion.Trigger label="Returns">
      <Accordion.Title>Returns</Accordion.Title>
      <Accordion.Indicator />
    </Accordion.Trigger>
    <Accordion.Content>{null}</Accordion.Content>
  </Accordion.Item>
</Accordion.Root>;

<Accordion.Root value={[]} onValueChange={(value, details) => details.source === "agent" && value.length} />;
api.current?.expand("shipping", "agent");

// @ts-expect-error Variants are default, surface or splitted.
<Accordion.Root variant="bordered" />;
// @ts-expect-error Selection is single or multiple.
<Accordion.Root selectionMode="none" />;
// @ts-expect-error The value is a list of item keys.
<Accordion.Root value="shipping" />;
// @ts-expect-error Items need a key.
<Accordion.Item />;
// @ts-expect-error Custom trigger content needs a spoken label.
<Accordion.Trigger>
  <Accordion.Indicator />
</Accordion.Trigger>;
// @ts-expect-error Custom parts must belong to this family.
<Accordion.Title part="wrong">Shipping</Accordion.Title>;
// @ts-expect-error Controller actions take a known source.
api.current?.toggle("shipping", "robot");

function CustomPart() {
  useAccordionPart({ part: "description" }, "title");
  // @ts-expect-error Another family's part cannot attach.
  useAccordionPart({ part: "editor" }, "title");
}
