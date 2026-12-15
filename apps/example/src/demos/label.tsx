import { Input } from "nitro-blocks/input";
import { Label } from "nitro-blocks/label";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "A required display name on a profile form.",
  states: "States",
  statesHint: "Standard, required with an error, and disabled.",
  name: "Display name", placeholder: "Amara Linden",
  invalid: "Email address", disabled: "Account ID", standard: "Company name",
} });

export default function LabelDemo() {
  const s = useStrings(catalog);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <Label.Scope label={s.name}>
          {(field) => <><Label.Root required /><Input.Root {...field} placeholder={s.placeholder} /></>}
        </Label.Scope>
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <Label.Root>{s.standard}</Label.Root>
        <Label.Root required invalid>{s.invalid}</Label.Root>
        <Label.Root disabled>{s.disabled}</Label.Root>
      </DemoSection>
    </DemoPage>
  );
}
