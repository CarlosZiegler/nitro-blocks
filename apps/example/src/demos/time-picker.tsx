import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { civilTime, TimePicker, timePickerPrimitive, type CivilTime } from "nitro-blocks/time-picker";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "The start of a shift. Opens wheels on iOS and the Material 3 dial on Android.",
    start: "Start time",
    placeholder: "Choose a time", done: "Done", cancel: "Cancel",
    variants: "Variants",
    variantsHint: "Compact, wheels or inline.", compact: "Compact", wheels: "Wheels", inline: "Inline",
    intervals: "Intervals",
    intervalsHint: "A minute interval and a range of allowed times.",
    quarter: "Every 15 minutes, 08:00 to 18:00", hint: "Opening hours only.",
    seconds: "Seconds",
    secondsHint: "Hours, minutes and seconds, for a duration.",
    timer: "Lap time", hours: "Hours", minutes: "Minutes", secondsLabel: "Seconds",
    clock: "Clock",
    clockHint: "A 12-hour or 24-hour clock.", twelve: "12-hour clock", twentyFour: "24-hour clock",
    controlled: "Controlled",
    current: "Current time: {value}", none: "None", clear: "Clear time",
    states: "States",
    statesHint: "Disabled, keeping its time.", locked: "Locked time",
    controller: "Controller",
    open: "Open time picker", alarm: "Alarm",
  },
});

export default function TimePickerDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState<CivilTime | null>(civilTime("09:30"));
  const [api] = useState(timePickerPrimitive.createApi);
  const field = { placeholder: t.placeholder, confirmLabel: t.done, cancelLabel: t.cancel };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <TimePicker.Root {...field} label={t.start} defaultValue={civilTime("09:00")} />
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsHint}>
        <TimePicker.Root {...field} label={t.compact} variant="compact" defaultValue={civilTime("07:15")} />
        <TimePicker.Root {...field} label={t.wheels} variant="wheels" minuteInterval={5} defaultValue={civilTime("12:45")} />
        <TimePicker.Root {...field} label={t.inline} variant="inline" defaultValue={civilTime("18:20")} />
      </DemoSection>
      <DemoSection title={t.intervals} description={t.intervalsHint}>
        <TimePicker.Root {...field} label={t.quarter} hint={t.hint} minuteInterval={15}
          minimum={civilTime("08:00")} maximum={civilTime("18:00")} />
      </DemoSection>
      <DemoSection title={t.seconds} description={t.secondsHint}>
        <TimePicker.Root {...field} label={t.timer} variant="inline" seconds hourCycle="h23"
          hourLabel={t.hours} minuteLabel={t.minutes} secondLabel={t.secondsLabel} defaultValue={civilTime("00:01:30")} />
      </DemoSection>
      <DemoSection title={t.clock} description={t.clockHint}>
        <TimePicker.Root {...field} label={t.twelve} hourCycle="h12" defaultValue={civilTime("14:30")} />
        <TimePicker.Root {...field} label={t.twentyFour} hourCycle="h23" defaultValue={civilTime("14:30")} />
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <TimePicker.Root {...field} label={t.locked} defaultValue={civilTime("10:00")} disabled />
      </DemoSection>
      <DemoSection title={t.controlled}>
        <TimePicker.Root {...field} label={t.alarm} value={value} onValueChange={setValue} api={api} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.current, { value: value ?? t.none })}</Text>
        <Button.Root label={t.clear} variant="ghost" onPress={() => setValue(null)} />
      </DemoSection>
      <DemoSection title={t.controller}>
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
