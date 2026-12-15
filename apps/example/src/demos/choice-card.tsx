import { useMemo, useState } from "react";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { BottomActionBar } from "nitro-blocks/bottom-action-bar";
import {
  ChoiceCard,
  choiceCardLabels,
  choicePosition,
  type ChoiceCardItem,
  type ChoiceLocale,
} from "nitro-blocks/choice-card";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "Choosing a plan and add-ons, with the total docked under the list.",
    group: "Plan",
    hint: "You can change this later.",
    monthly: "Monthly",
    monthlyDetail: "Billed every month",
    yearly: "Yearly",
    yearlyDetail: "Best for a full year",
    yearlyMore: "Billed once a year.",
    team: "Team",
    teamDetail: "Up to 10 people",
    enterprise: "Enterprise",
    enterpriseDetail: "Talk to sales",
    save: "Save 20%",
    popular: "Popular",
    addons: "Add-ons",
    priority: "Priority",
    alerts: "Alerts",
    seats: "Extra seats",
    billed: "Billed today",
    details: "Details",
    notice: "Taxes calculated at checkout.",
    continue: "Continue",
    selected: "Selected add-ons: {value}",
    none: "None",
    accessibilityTitle: "Accessibility & i18n",
    accessibilityDescription: "Each card says where it sits in the group, here in four locales.",
  },
});

const locales: ChoiceLocale[] = ["en", "de", "pt-BR", "fr"];

function usd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function ChoiceCardDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [plan, setPlan] = useState("yearly");
  const [addons, setAddons] = useState<readonly string[]>(["priority"]);
  const [note, setNote] = useState<string>(s.hint);
  const plans = useMemo<ChoiceCardItem[]>(
    () => [
      { value: "monthly", title: s.monthly, description: s.monthlyDetail, price: usd(12), compareAt: usd(15) },
      {
        value: "yearly",
        title: s.yearly,
        description: s.yearlyDetail,
        price: usd(96),
        compareAt: usd(144),
        badge: s.save,
        detail: s.yearlyMore,
      },
      { value: "team", title: s.team, description: s.teamDetail, price: usd(240), badge: s.popular },
      { value: "enterprise", title: s.enterprise, description: s.enterpriseDetail, disabled: true },
    ],
    [s],
  );
  const tiles = useMemo<ChoiceCardItem[]>(
    () => [
      { value: "priority", title: s.priority, icon: "star.fill" },
      { value: "alerts", title: s.alerts, icon: "bell.fill" },
      { value: "seats", title: s.seats, icon: "person.fill", disabled: true },
    ],
    [s],
  );
  const amounts: Record<string, number> = { monthly: 12, yearly: 96, team: 240 };
  const selected = plans.find((item) => item.value === plan);
  const rolling = amounts[plan];
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        {/* Keep the docked total and tax notice inside the example, above the locale samples. */}
        <View layout={{ height: 640, marginHorizontal: -tokens.spacing.gutter, overflow: "hidden" }}>
          <ScrollView layout={{ flex: 1 }} style={{ background: tokens.colors.background }}>
            <ScrollViewContent
              layout={{
                paddingHorizontal: tokens.spacing.gutter,
                paddingTop: tokens.spacing.md,
                paddingBottom: 220,
                gap: tokens.spacing.lg,
              }}
            >
              <ChoiceCard.Root
                label={s.group}
                hint={note}
                selection="single"
                value={[plan]}
                onValueChange={(next) => {
                  const key = next[0];
                  if (key) setPlan(key);
                }}
                items={plans}
              />
              <ChoiceCard.Root
                label={s.addons}
                selection="multiple"
                variant="grid"
                value={addons}
                onValueChange={setAddons}
                items={tiles}
              />
              <Text {...muted}>
                {s.selected.replace("{value}", addons.length > 0 ? addons.join(", ") : s.none)}
              </Text>
            </ScrollViewContent>
          </ScrollView>
          <BottomActionBar.Root
            label={s.group}
            price={selected?.title ?? s.group}
            subtitle={s.billed}
            linkLabel={s.details}
            onLink={() => setNote(s.yearlyMore)}
            actionLabel={s.continue}
            rollingValue={rolling}
            formatRolling={usd}
            notice={s.notice}
            avoidKeyboard={false}
            safeArea={false}
            onAction={() => setNote(s.billed)}
          />
        </View>
      </DemoSection>

      <DemoSection title={s.accessibilityTitle} description={s.accessibilityDescription}>
        {locales.map((locale) => (
          <Text key={locale} {...muted}>
            {locale}: {choicePosition(1, 3, true, choiceCardLabels(locale))}
          </Text>
        ))}
      </DemoSection>
    </DemoPage>
  );
}
