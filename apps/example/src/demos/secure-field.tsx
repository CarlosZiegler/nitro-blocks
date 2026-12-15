import { useState } from "react";
import { SecureField, secureFieldPrimitive } from "nitro-blocks/secure-field";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Changing a password: the current one, then a new one with strong-password rules.",
  sizes: "Sizes",
  states: "States",
  statesHint: "Passwords that do not match, and a disabled field.",
  controlled: "Controlled",
  controller: "Controller",
  current: "Current password", currentHint: "Use the password for your account.",
  next: "New password", nextHint: "Use at least 12 characters.", placeholder: "Enter password",
  small: "Small", medium: "Medium", large: "Large",
  error: "The passwords don’t match.", confirm: "Confirm password", locked: "Password changes are disabled.",
  readout: "Characters entered: {count}",
  focus: "Focus password", dismiss: "Dismiss keyboard",
} });

export default function SecureFieldDemo() {
  const s = useStrings(catalog);
  const [password, setPassword] = useState("");
  const [api] = useState(secureFieldPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <SecureField.Root label={s.current} hint={s.currentHint} placeholder={s.placeholder} />
        <SecureField.Root label={s.next} hint={s.nextHint} variant="filled" passwordKind="new-password"
          passwordRules="minlength: 12;" />
      </DemoSection>
      <DemoSection title={s.sizes}>
        <SecureField.Root label={s.small} size="sm" />
        <SecureField.Root label={s.medium} size="md" />
        <SecureField.Root label={s.large} size="lg" />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <SecureField.Root label={s.confirm} error={s.error} />
        <SecureField.Root label={s.current} hint={s.locked} disabled />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <SecureField.Root label={s.current} value={password} onValueChange={setPassword} api={api} />
        <FormReadout>{format(s.readout, { count: password.length })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.focus} onPress={() => api.current?.focus()} />
          <FormAction label={s.dismiss} onPress={() => api.current?.blur()} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
