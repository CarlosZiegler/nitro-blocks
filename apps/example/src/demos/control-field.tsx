import { useState } from "react";
import { Checkbox, checkboxPrimitive } from "nitro-blocks/checkbox";
import { ControlField, controlFieldPrimitive } from "nitro-blocks/control-field";
import { Switch, switchPrimitive } from "nitro-blocks/switch";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Notification preferences, one row with a switch and one with a checkbox.",
  states: "States",
  controlled: "Controlled",
  controller: "Controller",
  reminders: "Weekly reminders", remindersHint: "Get a summary of pending work every Monday.",
  receipts: "Email receipts", receiptsHint: "Keep a copy of each payment in your inbox.",
  disabled: "Organization updates", disabledHint: "Managed by your organization.",
  updates: "Product updates", on: "Product updates are on.", off: "Product updates are off.",
  toggle: "Toggle product updates",
} });

export default function ControlFieldDemo() {
  const s = useStrings(catalog);
  const [enabled, setEnabled] = useState(false);
  const [reminders] = useState(switchPrimitive.createApi);
  const [receipts] = useState(checkboxPrimitive.createApi);
  const [updates] = useState(switchPrimitive.createApi);
  const [api] = useState(controlFieldPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <ControlField.Root label={s.reminders} description={s.remindersHint} controlApi={reminders}
          control={(field) => <Switch.Root {...field} api={reminders} defaultValue><Switch.Control /></Switch.Root>} />
        <ControlField.Root label={s.receipts} description={s.receiptsHint} controlApi={receipts}
          control={(field) => <Checkbox.Root {...field} api={receipts}><Checkbox.Control /></Checkbox.Root>} />
      </DemoSection>
      <DemoSection title={s.states}>
        <ControlField.Root label={s.disabled} description={s.disabledHint} disabled
          control={(field) => <Switch.Root {...field}><Switch.Control /></Switch.Root>} />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <ControlField.Root label={s.updates} api={api} controlApi={updates}
          control={(field) => <Switch.Root {...field} api={updates} value={enabled} onValueChange={setEnabled}>
            <Switch.Control />
          </Switch.Root>} />
        <FormReadout>{enabled ? s.on : s.off}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <FormAction label={s.toggle} onPress={() => api.current?.press()} />
      </DemoSection>
    </DemoPage>
  );
}
