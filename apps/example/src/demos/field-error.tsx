import { useState } from "react";
import { Button } from "nitro-blocks/button";
import { FieldError } from "nitro-blocks/field-error";
import { Input } from "nitro-blocks/input";
import { Label } from "nitro-blocks/label";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "An email address that fails validation, with the message under the field.",
  states: "States",
  statesHint: "Shown and hidden. VoiceOver announces the message when it appears.",
  email: "Email address", value: "ada.example.com",
  error: "Enter an email address with an @ symbol.",
  unavailable: "This address is already in use.", show: "Show message", hide: "Hide message",
} });

export default function FieldErrorDemo() {
  const s = useStrings(catalog);
  const [visible, setVisible] = useState(false);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <Label.Scope label={s.email}>
          {(field) => <>
            <Label.Root invalid />
            <Input.Root {...field} defaultValue={s.value} invalid />
            <FieldError.Root announce={false}>{s.error}</FieldError.Root>
          </>}
        </Label.Scope>
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <Button.Root variant="secondary" layout={{ alignSelf: "flex-start" }} label={visible ? s.hide : s.show} onPress={() => setVisible(!visible)} />
        <FieldError.Root>{visible ? s.unavailable : undefined}</FieldError.Root>
      </DemoSection>
    </DemoPage>
  );
}
