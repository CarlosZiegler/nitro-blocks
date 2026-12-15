import { Description } from "nitro-blocks/description";
import { Input } from "nitro-blocks/input";
import { Label } from "nitro-blocks/label";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Helper text under the address field of a workspace profile.",
  states: "States",
  statesHint: "Helper text on its own, enabled and disabled.",
  url: "Workspace address", placeholder: "workroom.example.com",
  hint: "People use this address to find your workspace.",
  standard: "Changes appear on your profile immediately.",
  disabled: "Only an administrator can edit this setting.",
} });

export default function DescriptionDemo() {
  const s = useStrings(catalog);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <Label.Scope label={s.url} description={s.hint}>
          {(field) => <><Label.Root /><Input.Root {...field} placeholder={s.placeholder} /><Description.Root /></>}
        </Label.Scope>
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <Description.Root>{s.standard}</Description.Root>
        <Description.Root disabled>{s.disabled}</Description.Root>
      </DemoSection>
    </DemoPage>
  );
}
