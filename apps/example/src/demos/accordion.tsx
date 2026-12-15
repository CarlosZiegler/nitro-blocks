import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import {
  Accordion,
  accordionPrimitive,
  type AccordionSize,
  type AccordionValue,
  type AccordionVariant,
} from "nitro-blocks/accordion";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "The delivery questions of a product page. Tap a row: the chevron turns and the content opens natively.",
    faq: "Delivery questions",
    variants: "Variants",
    variantsNote:
      "Default, surface and splitted open one item at a time. The last one uses selectionMode multiple to keep several open.",
    default: "Default",
    surface: "Surface",
    splitted: "Splitted",
    shipping: "Shipping",
    shippingDetail: "Arrives Friday",
    shippingBody: "Standard delivery takes two to four business days. Express orders placed before noon ship the same day.",
    returns: "Returns",
    returnsBody: "Return any unused item within 30 days. The label is free and the refund reaches your card in five days.",
    warranty: "Warranty",
    warrantyBody: "Every device includes a one-year limited warranty that covers manufacturing defects.",
    expanded: "Expanded",
    collapsed: "Collapsed",
    multiple: "Multiple",
    sizes: "Sizes",
    sizeTitle: "Size {size}",
    sizeBody: "The trigger height and title step grow with the size.",
    states: "States",
    statesNote: "A disabled item dims and ignores touch, VoiceOver, the agent and the api.",
    unavailable: "Gift wrapping",
    unavailableDetail: "Not available for this order",
    controlled: "Controlled",
    controlledNote: "The expanded keys live in this screen's state.",
    open: "Open: {keys}",
    nothing: "nothing",
    controller: "Controller",
    controllerNote: "The api expands, collapses and toggles through the same path as touch.",
    expand: "Expand returns",
    collapse: "Collapse returns",
    toggle: "Toggle warranty",
    result: "Last result: {status}",
    none: "none",
  },
});

const variants: readonly AccordionVariant[] = ["default", "surface", "splitted"];
const sizes: readonly AccordionSize[] = ["sm", "md", "lg"];

export default function AccordionDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState<AccordionValue>(["shipping"]);
  const [status, setStatus] = useState<string>(t.none);
  const [api] = useState(() => accordionPrimitive.createApi());
  const body = textStyle(tokens, "subheadline", tokens.colors.muted);
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const itemNames: Readonly<Record<string, string>> = { shipping: t.shipping, returns: t.returns, warranty: t.warranty };
  const items = (prefix: string) => (
    <>
      <Accordion.Item itemKey={`${prefix}shipping`}>
        <Accordion.Trigger description={t.shippingDetail}>{t.shipping}</Accordion.Trigger>
        <Accordion.Content>
          <Text {...body}>{t.shippingBody}</Text>
        </Accordion.Content>
      </Accordion.Item>
      <Accordion.Item itemKey={`${prefix}returns`}>
        <Accordion.Trigger>{t.returns}</Accordion.Trigger>
        <Accordion.Content>
          <Text {...body}>{t.returnsBody}</Text>
        </Accordion.Content>
      </Accordion.Item>
      <Accordion.Item itemKey={`${prefix}warranty`}>
        <Accordion.Trigger>{t.warranty}</Accordion.Trigger>
        <Accordion.Content>
          <Text {...body}>{t.warrantyBody}</Text>
        </Accordion.Content>
      </Accordion.Item>
    </>
  );
  const labels = { expandedLabel: t.expanded, collapsedLabel: t.collapsed };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Accordion.Root variant="surface" label={t.faq} defaultValue={["example-shipping"]} {...labels}>
          {items("example-")}
        </Accordion.Root>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        {variants.map((variant) => (
          <Accordion.Root
            key={variant}
            variant={variant}
            label={t[variant]}
            defaultValue={variant === "surface" ? ["surface-shipping"] : []}
            {...labels}
          >
            {items(`${variant}-`)}
          </Accordion.Root>
        ))}
        <Accordion.Root
          variant="surface"
          selectionMode="multiple"
          label={t.multiple}
          defaultValue={["m-shipping", "m-returns"]}
          {...labels}
        >
          {items("m-")}
        </Accordion.Root>
      </DemoSection>
      <DemoSection title={t.sizes}>
        {sizes.map((size) => (
          <Accordion.Root key={size} variant="surface" size={size} {...labels}>
            <Accordion.Item itemKey={size}>
              <Accordion.Trigger>{format(t.sizeTitle, { size })}</Accordion.Trigger>
              <Accordion.Content>
                <Text {...body}>{t.sizeBody}</Text>
              </Accordion.Content>
            </Accordion.Item>
          </Accordion.Root>
        ))}
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote}>
        <Accordion.Root variant="surface" {...labels}>
          <Accordion.Item itemKey="gift" disabled>
            <Accordion.Trigger description={t.unavailableDetail}>{t.unavailable}</Accordion.Trigger>
            <Accordion.Content>{null}</Accordion.Content>
          </Accordion.Item>
          <Accordion.Item itemKey="state-returns">
            <Accordion.Trigger>{t.returns}</Accordion.Trigger>
            <Accordion.Content>
              <Text {...body}>{t.returnsBody}</Text>
            </Accordion.Content>
          </Accordion.Item>
        </Accordion.Root>
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledNote}>
        <Accordion.Root variant="splitted" value={value} onValueChange={setValue} {...labels}>
          {items("")}
        </Accordion.Root>
        <Text {...note}>
          {format(t.open, { keys: value.length > 0 ? value.map((key) => itemNames[key]).join(", ") : t.nothing })}
        </Text>
      </DemoSection>
      <DemoSection title={t.controller} description={t.controllerNote}>
        <Accordion.Root variant="surface" selectionMode="multiple" api={api} {...labels}>
          {items("api-")}
        </Accordion.Root>
        <DemoRow>
          <Button.Root label={t.expand} onPress={() => setStatus(api.current?.expand("api-returns") ?? t.none)} />
          <Button.Root label={t.collapse} onPress={() => setStatus(api.current?.collapse("api-returns") ?? t.none)} />
          <Button.Root label={t.toggle} onPress={() => setStatus(api.current?.toggle("api-warranty") ?? t.none)} />
        </DemoRow>
        <Text {...note}>{format(t.result, { status })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
