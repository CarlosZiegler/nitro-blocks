import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  addDays,
  Calendar,
  calendarPrimitive,
  daysBetween,
  presetRanges,
  weekdayOf,
  type CalendarPreset,
  type CivilDate,
  type DateRange,
  type DayContent,
  type FlexibilityOption,
} from "nitro-blocks/calendar";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { launch } from "../launch";

/** `-exampleScreen dates` opens the dates sheet with a stay chosen, for screenshots. */
const showcase = launch.screen === "dates";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "A stay booking: a dates sheet with nightly prices, booked nights struck through, quick picks and flexibility.",
    stay: "Lakeside cabin", stayDetail: "Two guests · Fictional listing", dates: "Dates", addDates: "Add dates",
    chooseDates: "Choose dates", editDates: "Change dates", sheet: "Choose your dates",
    checkIn: "Check-in", checkOut: "Check-out", addDate: "Add date", clear: "Clear dates", save: "Save",
    night: "{count} night", nights: "{count} nights", perNight: "{price} per night", total: "Total {price}",
    lowest: "lowest price", today: "Today", selected: "Selected", inRange: "In your stay", booked: "Booked",
    minStay: "Minimum stay is two nights.", thisWeekend: "This weekend", nextWeek: "Next 7 nights",
    exact: "Exact dates", plusOne: "± 1 day", plusTwo: "± 2 days", plusWeek: "± 7 days",
    weekStrip: "Week strip",
    week: "Your week", weekHint: "A week strip with the same engine, for a compact schedule.",
    meeting: "Meeting date",
    previous: "Previous month", next: "Next month",
    variants: "Variants",
    variantsHint: "Modes: a range, as in Example; multiple dates, here up to five days; a single date, in Controller.",
    shifts: "Shift days", picked: "{count} of 5 days",
    controller: "Controller",
    controllerHint: "A single date with event dots and today's ring. The app shows today, pages and clears it.",
    showToday: "Show today", nextPage: "Next page",
    clearAll: "Clear", events: "Events", none: "None",
  },
});

const nightly = (date: CivilDate) => {
  // Fictional prices: weekends cost more, a few weekdays are cheaper.
  const weekday = weekdayOf(date);
  const base = weekday === 5 || weekday === 6 ? 182 : 148;
  const dip = Number(date.slice(8, 10)) % 7 === 3 ? 26 : 0;
  return base - dip;
};

function useStay(today: CivilDate) {
  return useMemo(() => {
    const booked = new Set<CivilDate>([addDays(today, 9), addDays(today, 10), addDays(today, 11), addDays(today, 23)]);
    return {
      booked,
      isDateUnavailable: (date: CivilDate) => booked.has(date),
    };
  }, [today]);
}

function formatPrice(value: number) {
  return `€${value}`;
}

export default function CalendarDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [today] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}` as CivilDate;
  });
  const stay = useStay(today);
  const [open, setOpen] = useState(showcase);
  const [booking, setBooking] = useState<DateRange | null>(() =>
    launch.screen === "dates" || launch.screen === "stay" ? { start: addDays(today, 3), end: addDays(today, 6) } : null);
  const [draft, setDraft] = useState<DateRange | null>(booking);
  const [flexibility, setFlexibility] = useState("exact");
  const [meeting, setMeeting] = useState<CivilDate | null>(null);
  const [shifts, setShifts] = useState<readonly CivilDate[]>([]);
  const [api] = useState(calendarPrimitive.createApi);

  const formatNights = (count: number) => format(count === 1 ? t.night : t.nights, { count });
  const presets = useMemo<CalendarPreset[]>(() => [
    { id: "weekend", label: t.thisWeekend, range: presetRanges.thisWeekend() },
    { id: "week", label: t.nextWeek, range: ({ today: day }) => ({ start: day, end: addDays(day, 7) }) },
  ], [t]);
  const flexibilityOptions = useMemo<FlexibilityOption[]>(() => [
    { id: "exact", label: t.exact, days: 0 },
    { id: "1", label: t.plusOne, days: 1 },
    { id: "2", label: t.plusTwo, days: 2 },
    { id: "7", label: t.plusWeek, days: 7 },
  ], [t]);
  const prices = useMemo(() => {
    // The cheapest night of each week is green.
    return (date: CivilDate): DayContent | undefined => {
      if (date < today || stay.booked.has(date)) return undefined;
      const price = nightly(date);
      const lowest = price < 140;
      return {
        subtitle: formatPrice(price),
        subtitleTone: lowest ? "success" : "muted",
        accessibilityLabel: lowest ? `${format(t.perNight, { price: formatPrice(price) })}, ${t.lowest}` : format(t.perNight, { price: formatPrice(price) }),
      };
    };
  }, [today, stay, t]);
  const events = useMemo(() => {
    const marked = new Map<CivilDate, DayContent>([
      [addDays(today, 2), { dots: ["accent"], accessibilityLabel: `1 ${t.events}` }],
      [addDays(today, 5), { dots: ["accent", "warning"], accessibilityLabel: `2 ${t.events}` }],
      [addDays(today, 12), { dots: ["success"], accessibilityLabel: `1 ${t.events}` }],
    ]);
    return (date: CivilDate) => marked.get(date);
  }, [today, t]);

  const nights = booking?.end ? daysBetween(booking.start, booking.end) : 0;
  let total = 0;
  for (let index = 0; index < nights && booking; index += 1) total += nightly(addDays(booking.start, index));
  const openSheet = () => {
    setDraft(booking);
    setOpen(true);
  };

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <View
          layout={{ gap: tokens.spacing.md, padding: tokens.spacing.lg }}
          style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card, cornerCurve: "continuous" }}
        >
          <View layout={{ gap: tokens.spacing.xxs }}>
            <Text {...textStyle(tokens, "title3")}>{t.stay}</Text>
            <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{t.stayDetail}</Text>
          </View>
          <Calendar.Root
            mode="range"
            label={t.dates}
            layout="week"
            value={booking}
            onValueChange={setBooking}
            startLabel={t.checkIn}
            endLabel={t.checkOut}
            minimum={today}
            minNights={2}
            isDateUnavailable={stay.isDateUnavailable}
            getDayContent={prices}
            formatNights={formatNights}
            unavailableLabel={t.booked}
            todayLabel={t.today}
            inRangeLabel={t.inRange}
            minNightsMessage={t.minStay}
            agentId="stay-week"
          />
          <View layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: tokens.spacing.md }}>
            <View layout={{ flex: 1, gap: 2 }}>
              <Text {...textStyle(tokens, "headline")}>
                {booking?.end ? formatNights(nights) : t.addDates}
              </Text>
              <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
                {booking?.end ? format(t.total, { price: formatPrice(total) }) : t.dates}
              </Text>
            </View>
            <Button.Root label={booking ? t.editDates : t.chooseDates} onPress={openSheet} />
          </View>
        </View>
        <Calendar.Sheet open={open} label={t.sheet} onDismiss={() => setOpen(false)}>
          <Calendar.Root
            mode="range"
            label={t.sheet}
            layout="months"
            value={draft}
            onValueChange={setDraft}
            onConfirm={(value) => {
              setBooking(value);
              setOpen(false);
            }}
            startLabel={t.checkIn}
            endLabel={t.checkOut}
            startPlaceholder={t.addDate}
            endPlaceholder={t.addDate}
            minimum={today}
            maximum={addDays(today, 365)}
            minNights={2}
            isDateUnavailable={stay.isDateUnavailable}
            getDayContent={prices}
            presets={presets}
            flexibilityOptions={flexibilityOptions}
            flexibility={flexibility}
            onFlexibilityChange={setFlexibility}
            formatNights={formatNights}
            todayLabel={t.today}
            inRangeLabel={t.inRange}
            unavailableLabel={t.booked}
            minNightsMessage={t.minStay}
            clearLabel={t.clear}
            confirmLabel={t.save}
            agentId="stay-sheet"
          />
        </Calendar.Sheet>
      </DemoSection>

      <DemoSection title={t.variants} description={t.variantsHint}>
        <Calendar.Root
          mode="multiple"
          label={t.shifts}
          value={shifts}
          onValueChange={setShifts}
          maxSelections={5}
          disabledWeekdays={[0]}
          previousLabel={t.previous}
          nextLabel={t.next}
          todayLabel={t.today}
          selectedLabel={t.selected}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(t.picked, { count: shifts.length })}
        </Text>
      </DemoSection>

      <DemoSection title={t.weekStrip} description={t.weekHint}>
        <Calendar.Root label={t.week} layout="week" value={meeting} onValueChange={setMeeting} getDayContent={events} todayLabel={t.today} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{meeting ?? t.none}</Text>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <Calendar.Root
          label={t.meeting}
          value={meeting}
          onValueChange={setMeeting}
          getDayContent={events}
          showsSubtitles={false}
          previousLabel={t.previous}
          nextLabel={t.next}
          todayLabel={t.today}
          selectedLabel={t.selected}
          api={api}
        />
        <DemoRow>
          <Button.Root label={t.showToday} variant="secondary" size="sm" onPress={() => { api.current?.showDate(today); }} />
          <Button.Root label={t.nextPage} variant="secondary" size="sm" onPress={() => { api.current?.nextPage(); }} />
          <Button.Root label={t.clearAll} variant="ghost" size="sm" onPress={() => { void api.current?.clear(); }} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
