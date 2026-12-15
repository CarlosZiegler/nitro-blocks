import { useState } from "react";
import { FieldError } from "nitro-blocks/field-error";
import { SearchField, searchFieldPrimitive } from "nitro-blocks/search-field";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Searching a catalog, with a cancel button while you type.",
  sizes: "Sizes",
  states: "States",
  statesHint: "A query that is too short, and a disabled field.",
  glass: "Liquid Glass",
  glassHint: "The glass capsule over content, holding a query.",
  controlled: "Controlled",
  controller: "Controller",
  search: "Search the catalog", query: "Ceramics", clear: "Clear search", cancel: "Cancel",
  small: "Small", medium: "Medium", large: "Large",
  error: "Use at least two characters.", invalidValue: "A", readout: "Query: {value}",
  submitted: "Submitted: {value}", empty: "Empty", focus: "Focus search", submit: "Submit search",
} });

export default function SearchFieldDemo() {
  const s = useStrings(catalog);
  const [value, setValue] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [api] = useState(searchFieldPrimitive.createApi);
  const props = { label: s.search, clearLabel: s.clear };
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <SearchField.Root {...props} placeholder={s.search} cancelLabel={s.cancel} />
      </DemoSection>
      <DemoSection title={s.sizes}>
        <SearchField.Root {...props} placeholder={s.small} size="sm" />
        <SearchField.Root {...props} placeholder={s.medium} size="md" />
        <SearchField.Root {...props} placeholder={s.large} size="lg" />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <SearchField.Root {...props} defaultValue={s.invalidValue} error={s.error} />
        <FieldError.Root announce={false}>{s.error}</FieldError.Root>
        <SearchField.Root {...props} placeholder={s.search} disabled cancelLabel={s.cancel} />
      </DemoSection>
      <DemoSection title={s.glass} description={s.glassHint} backdrop>
        <SearchField.Root {...props} variant="glass" defaultValue={s.query} />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <SearchField.Root {...props} value={value} onValueChange={setValue} cancelLabel={s.cancel} api={api}
          onSubmit={(query) => { setSubmitted(query); api.current?.blur(); }} />
        <FormReadout>{format(s.readout, { value: value || s.empty })}</FormReadout>
        {submitted ? <FormReadout>{format(s.submitted, { value: submitted })}</FormReadout> : null}
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.focus} onPress={() => api.current?.focus()} />
          <FormAction label={s.clear} onPress={() => api.current?.clear()} />
          <FormAction label={s.submit} onPress={() => api.current?.submit()} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
