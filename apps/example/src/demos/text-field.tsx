import { useState } from "react";
import { TextField, textFieldPrimitive } from "nitro-blocks/text-field";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Contact details at checkout: an email for the receipt and a full name in the filled style.",
  sizes: "Sizes",
  states: "States",
  statesHint: "An invalid email with its error, and a disabled workspace.",
  controlled: "Controlled",
  controller: "Controller",
  email: "Email address", emailExample: "name@example.com",
  emailHint: "We’ll send your receipt to this address.", clearEmail: "Clear email",
  name: "Full name", nameValue: "Amara Linden", compact: "Small", standard: "Medium", large: "Large",
  workspace: "Workspace", workspaceValue: "Design", invalid: "Enter a valid email address.",
  invalidValue: "ada", readout: "Email: {value}", empty: "Empty",
  focus: "Focus email", clear: "Clear email",
} });

export default function TextFieldDemo() {
  const s = useStrings(catalog);
  const [email, setEmail] = useState("");
  const [api] = useState(textFieldPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <TextField.Root label={s.email} hint={s.emailHint} placeholder={s.emailExample}
          clearLabel={s.clearEmail} keyboard="email" contentType="email" autocapitalize="none" autocorrect={false} />
        <TextField.Root label={s.name} variant="filled" defaultValue={s.nameValue} contentType="name" />
      </DemoSection>
      <DemoSection title={s.sizes}>
        <TextField.Root label={s.compact} size="sm" />
        <TextField.Root label={s.standard} size="md" />
        <TextField.Root label={s.large} size="lg" />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <TextField.Root label={s.email} error={s.invalid} defaultValue={s.invalidValue} />
        <TextField.Root label={s.workspace} defaultValue={s.workspaceValue} disabled />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <TextField.Root label={s.email} value={email} onValueChange={setEmail} api={api} />
        <FormReadout>{format(s.readout, { value: email || s.empty })}</FormReadout>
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
