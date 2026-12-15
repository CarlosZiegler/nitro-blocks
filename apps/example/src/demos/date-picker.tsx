import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { civilDate, DatePicker, datePickerPrimitive, type CivilDate } from "nitro-blocks/date-picker";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "The due date of a task, limited to December and January.",
    due: "Due date", hint: "Choose a date in December or January.",
    placeholder: "Choose a date", done: "Done", cancel: "Cancel",
    sizes: "Sizes",
    sizesHint: "The default field, as above, or a compact one.", compact: "Compact field",
    states: "States",
    statesHint: "Disabled, keeping its date.", disabledField: "Locked date",
    controlled: "Controlled",
    current: "Current date: {value}", none: "None", clear: "Clear date",
    controller: "Controller",
    open: "Open date picker", schedule: "Scheduled date",
    monthEnd: "Month end",
    monthEndHint: "Turn only the month wheel. The day shortens to fit the month.",
    monthEndField: "Month end date", confirmed: "Confirmed date: {value}",
  },
});

const minimum = civilDate("2026-12-01");
const maximum = civilDate("2027-01-31");
const initial = civilDate("2026-12-15");
const monthEnd = civilDate("2027-01-31");

export default function DatePickerDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState<CivilDate | null>(initial);
  const [lastDay, setLastDay] = useState<CivilDate | null>(monthEnd);
  const [api] = useState(datePickerPrimitive.createApi);
  const field = { placeholder: t.placeholder, confirmLabel: t.done, cancelLabel: t.cancel, minimum, maximum };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <DatePicker.Root {...field} label={t.due} hint={t.hint} defaultValue={initial} />
      </DemoSection>
      <DemoSection title={t.sizes} description={t.sizesHint}>
        <DatePicker.Root {...field} label={t.compact} size="compact" />
      </DemoSection>
      {/* No bounds, so any month is confirmable. NitroUIUITests turns this field's month wheel. */}
      <DemoSection title={t.monthEnd} description={t.monthEndHint}>
        <DatePicker.Root placeholder={t.placeholder} confirmLabel={t.done} cancelLabel={t.cancel}
          label={t.monthEndField} value={lastDay} onValueChange={setLastDay} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.confirmed, { value: lastDay ?? t.none })}</Text>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <DatePicker.Root {...field} label={t.disabledField} defaultValue={initial} disabled />
      </DemoSection>
      <DemoSection title={t.controlled}>
        <DatePicker.Root {...field} label={t.due} value={value} onValueChange={setValue} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.current, { value: value ?? t.none })}</Text>
        <Button.Root label={t.clear} variant="secondary" onPress={() => setValue(null)} />
      </DemoSection>
      <DemoSection title={t.controller}>
        <DatePicker.Root {...field} label={t.schedule} api={api} />
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
