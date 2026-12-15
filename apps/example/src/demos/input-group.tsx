import { useState } from "react";
import { FieldError } from "nitro-blocks/field-error";
import { Icon } from "nitro-blocks/icon";
import { IconButton } from "nitro-blocks/icon-button";
import { InputGroup, inputGroupPrimitive } from "nitro-blocks/input-group";
import { useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "A price in US dollars, with the currency symbol before and the code after.",
  sizes: "Sizes",
  composition: "Composition",
  compositionHint: "An icon prefix and a text suffix around a filled field.",
  states: "States",
  statesHint: "An invalid price with its error, and a disabled price.",
  controlled: "Controlled",
  controller: "Controller",
  price: "Price in US dollars", currencySymbol: "$", currency: "USD", priceExample: "24.00",
  domain: "Workspace domain", domainSuffix: ".studio", domainExample: "workroom", clearDomain: "Clear domain",
  small: "Small", medium: "Medium", large: "Large",
  invalid: "Enter a valid price.", invalidValue: "0", disabledValue: "15.00",
  readout: "Domain: {value}", empty: "Empty",
  focus: "Focus domain", clear: "Clear domain",
} });

export default function InputGroupDemo() {
  const s = useStrings(catalog);
  const { tokens } = useTheme();
  const [value, setValue] = useState("");
  const [api] = useState(inputGroupPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <InputGroup.Root label={s.price} defaultValue={s.priceExample} keyboard="decimal">
          <InputGroup.Prefix>{s.currencySymbol}</InputGroup.Prefix>
          <InputGroup.Input />
          <InputGroup.Suffix>{s.currency}</InputGroup.Suffix>
        </InputGroup.Root>
      </DemoSection>
      <DemoSection title={s.sizes}>
        <InputGroup.Root label={s.small} placeholder={s.small} size="sm" />
        <InputGroup.Root label={s.medium} placeholder={s.medium} size="md" />
        <InputGroup.Root label={s.large} placeholder={s.large} size="lg" />
      </DemoSection>
      <DemoSection title={s.composition} description={s.compositionHint}>
        <InputGroup.Root label={s.domain} variant="filled" placeholder={s.domainExample}>
          <InputGroup.Prefix decorative><Icon symbol="globe" size={17} color={tokens.colors.muted} /></InputGroup.Prefix>
          <InputGroup.Input />
          <InputGroup.Suffix>{s.domainSuffix}</InputGroup.Suffix>
        </InputGroup.Root>
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <InputGroup.Root label={s.price} defaultValue={s.invalidValue} error={s.invalid}>
          <InputGroup.Prefix>{s.currencySymbol}</InputGroup.Prefix><InputGroup.Input />
        </InputGroup.Root>
        <FieldError.Root announce={false}>{s.invalid}</FieldError.Root>
        <InputGroup.Root label={s.price} defaultValue={s.disabledValue} disabled>
          <InputGroup.Prefix>{s.currencySymbol}</InputGroup.Prefix><InputGroup.Input />
        </InputGroup.Root>
      </DemoSection>
      <DemoSection title={s.controlled}>
        <InputGroup.Root label={s.domain} value={value} onValueChange={setValue} api={api} size="lg">
          <InputGroup.Input />
          <InputGroup.Suffix>
            <IconButton.Root label={s.clearDomain} size="sm" onPress={() => { api.current?.clear(); }}
              icon={({ size, color }) => <Icon symbol="xmark" size={size} color={color} />} />
          </InputGroup.Suffix>
        </InputGroup.Root>
        <FormReadout>{format(s.readout, { value: value || s.empty })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.focus} onPress={() => api.current?.focus()} />
          <FormAction label={s.clear} onPress={() => { api.current?.clear(); }} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
