import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { addDays, civilDate, type CivilDate } from "nitro-blocks/calendar";
import {
  DateRangePicker,
  dateRangePickerPrimitive,
  presetRanges,
  type CalendarPreset,
  type CompleteDateRange,
} from "nitro-blocks/date-range-picker";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Trip dates: a field that opens the calendar in a bottom sheet, with quick picks.",
    trip: "Trip dates", placeholder: "Add dates", start: "Start date", end: "End date", save: "Save",
    cancel: "Close", clear: "Clear", day: "{count} day", days: "{count} days",
    lastWeek: "Last 7 days", lastMonth: "Last 30 days", thisMonth: "This month", weekend: "This weekend",
    variants: "Variants",
    variantsHint: "Inline shows the same calendar in place, for reports and filters.",
    report: "Report period", previous: "Previous month", next: "Next month",
    states: "States",
    statesHint: "Disabled, keeping its range.", locked: "Locked period",
    controlled: "Controlled",
    current: "Current range: {value}", none: "None", reset: "Reset",
    controller: "Controller",
    open: "Open range picker", today: "Today", inRange: "In range",
  },
});

const fixed: CompleteDateRange = { start: civilDate("2026-12-14"), end: civilDate("2026-12-18") };

export default function DateRangePickerDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState<CompleteDateRange | null>(null);
  const [api] = useState(dateRangePickerPrimitive.createApi);
  const formatDays = (count: number) => format(count === 1 ? t.day : t.days, { count });
  const presets = useMemo<CalendarPreset[]>(() => [
    { id: "last7", label: t.lastWeek, range: presetRanges.lastDays(7) },
    { id: "last30", label: t.lastMonth, range: presetRanges.lastDays(30) },
    { id: "month", label: t.thisMonth, range: presetRanges.thisMonth() },
  ], [t]);
  const field = {
    placeholder: t.placeholder, startLabel: t.start, endLabel: t.end, confirmLabel: t.save, cancelLabel: t.cancel,
    clearLabel: t.clear, startPlaceholder: t.placeholder, endPlaceholder: t.placeholder, todayLabel: t.today,
    inRangeLabel: t.inRange, minNights: 0,
  };
  const today = new Date();
  const now = civilDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <DateRangePicker.Root {...field} label={t.trip} presets={[{ id: "weekend", label: t.weekend, range: presetRanges.thisWeekend() }]}
          minimum={now} maximum={addDays(now, 365) as CivilDate} minNights={1} formatNights={(n) => formatDays(n + 1)} />
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsHint}>
        <DateRangePicker.Root {...field} label={t.report} presentation="inline" presets={presets}
          maximum={now} previousLabel={t.previous} nextLabel={t.next} formatNights={(n) => formatDays(n + 1)} />
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <DateRangePicker.Root {...field} label={t.locked} defaultValue={fixed} disabled />
      </DemoSection>
      <DemoSection title={t.controlled}>
        <DateRangePicker.Root {...field} label={t.trip} value={value} onValueChange={setValue} api={api} presets={presets} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(t.current, { value: value ? `${value.start} – ${value.end}` : t.none })}
        </Text>
        <Button.Root label={t.reset} variant="ghost" onPress={() => setValue(null)} />
      </DemoSection>
      <DemoSection title={t.controller}>
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
