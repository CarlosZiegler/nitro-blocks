import { useState } from "react";
import { TextArea, textAreaPrimitive } from "nitro-blocks/text-area";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Delivery notes that grow up to five lines with a counter, and feedback in the filled style.",
  sizes: "Sizes",
  states: "States",
  statesHint: "A missing reason with its error, and a disabled policy.",
  controlled: "Controlled",
  controller: "Controller",
  note: "Delivery notes", hint: "Include details that will help the courier.",
  placeholder: "Leave the package at…", feedback: "Feedback", feedbackValue: "The instructions were clear.\nThe package arrived on time.",
  small: "Small", medium: "Medium", large: "Large", reason: "Reason",
  error: "Enter a reason before submitting.", policy: "Delivery policy", policyValue: "A signature is required at delivery.",
  readout: "Characters entered: {count}", count: "{count} of {limit} characters",
  focus: "Focus notes", clear: "Clear notes",
} });

export default function TextAreaDemo() {
  const s = useStrings(catalog);
  const [note, setNote] = useState("");
  const [api] = useState(textAreaPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <TextArea.Root label={s.note} hint={s.hint} placeholder={s.placeholder}
          resize="growing" minRows={2} maxRows={5} maxLength={120}
          counterLabel={(count, limit) => format(s.count, { count, limit: limit ?? 120 })} />
        <TextArea.Root label={s.feedback} variant="filled" minRows={2} defaultValue={s.feedbackValue} />
      </DemoSection>
      <DemoSection title={s.sizes}>
        <TextArea.Root label={s.small} minRows={1} size="sm" />
        <TextArea.Root label={s.medium} minRows={1} size="md" />
        <TextArea.Root label={s.large} minRows={1} size="lg" />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <TextArea.Root label={s.reason} minRows={2} error={s.error} />
        <TextArea.Root label={s.policy} minRows={2} defaultValue={s.policyValue} disabled />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <TextArea.Root label={s.note} value={note} onValueChange={setNote} api={api} />
        <FormReadout>{format(s.readout, { count: note.length })}</FormReadout>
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
