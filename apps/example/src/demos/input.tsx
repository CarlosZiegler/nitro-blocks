import { useState } from "react";
import { FieldError } from "nitro-blocks/field-error";
import { Input, inputPrimitive } from "nitro-blocks/input";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "A website address, typed with the URL keyboard.",
  variants: "Variants",
  variantsHint: "Outline, the default, and filled.",
  sizes: "Sizes",
  states: "States",
  statesHint: "An invalid domain with its error, and a disabled ID.",
  controlled: "Controlled",
  controller: "Controller",
  address: "Website", domain: "example.com", project: "Project name", projectValue: "Studio",
  small: "Small", medium: "Medium", large: "Large",
  invalid: "Use a valid domain.", invalidValue: "example", disabled: "Project ID", disabledValue: "PRJ-0042",
  readout: "Project name: {value}", empty: "Empty",
  focus: "Focus input", clear: "Clear input",
} });

export default function InputDemo() {
  const s = useStrings(catalog);
  const [value, setValue] = useState("");
  const [api] = useState(inputPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <Input.Root label={s.address} placeholder={s.domain} keyboard="url" contentType="url" />
      </DemoSection>
      <DemoSection title={s.variants} description={s.variantsHint}>
        <Input.Root label={s.project} defaultValue={s.projectValue} />
        <Input.Root label={s.project} variant="filled" defaultValue={s.projectValue} />
      </DemoSection>
      <DemoSection title={s.sizes}>
        <Input.Root label={s.small} placeholder={s.small} size="sm" />
        <Input.Root label={s.medium} placeholder={s.medium} size="md" />
        <Input.Root label={s.large} placeholder={s.large} size="lg" />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <Input.Root label={s.address} defaultValue={s.invalidValue} error={s.invalid} />
        <FieldError.Root announce={false}>{s.invalid}</FieldError.Root>
        <Input.Root label={s.disabled} defaultValue={s.disabledValue} disabled />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <Input.Root label={s.project} value={value} onValueChange={setValue} api={api} />
        <FormReadout>{format(s.readout, { value: value || s.empty })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.focus} onPress={() => api.current?.focus()} />
          <FormAction label={s.clear} onPress={() => api.current?.clear()} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
