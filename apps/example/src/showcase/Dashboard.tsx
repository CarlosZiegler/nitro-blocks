import { useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { useNavigation } from "nitro-ui-navigation";
import { Avatar } from "nitro-blocks/avatar";
import { Badge } from "nitro-blocks/badge";
import { BarChart } from "nitro-blocks/bar-chart";
import { Button } from "nitro-blocks/button";
import { Icon } from "nitro-blocks/icon";
import { IconButton } from "nitro-blocks/icon-button";
import { LineChart } from "nitro-blocks/line-chart";
import { ListRow, ListSection } from "nitro-blocks/list-row";
import { PressableFeedback } from "nitro-blocks/pressable-feedback";
import { Progress } from "nitro-blocks/progress";
import { RingChart } from "nitro-blocks/ring-chart";
import { SearchField } from "nitro-blocks/search-field";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { Sparkline } from "nitro-blocks/sparkline";
import { Switch } from "nitro-blocks/switch";
import { Tabs } from "nitro-blocks/tabs";
import { useTheme } from "nitro-blocks/theme";
import { format } from "../i18n";
import { settings, useSettings } from "../settings";
import { useCopy } from "./copy";
import {
  accounts,
  categorySpending,
  compactMoney,
  ledger,
  money,
  monthlySpending,
  paymentCards,
  spending,
  weeklyTrend,
} from "./ledger";
import { useBank, type Navigation, type Tab } from "./state";
import { useKeyboardCover } from "../shell/keyboard";
import { symbolFallback } from "../shell/symbols";
import { Contours, GlyphButton, Group, Link, Page, Row, TransactionRow, Type } from "./ui";

const tabs = [
  ["home", "house"],
  ["insights", "chart.bar"],
  ["payments", "arrow.left.arrow.right"],
  ["cards", "creditcard"],
  ["profile", "person.crop.circle"],
] as const;

export function Dashboard() {
  const { tab, setTab } = useBank();
  const t = useCopy();
  const {
    tokens: { colors: c, text },
    material,
  } = useTheme();
  const inset = useSafeAreaInsets();
  // The labels follow Dynamic Type up to the size five of them still fit across the bar.
  const tabLabel = text.caption2.fontSize > 14 ? { fontSize: 14, lineHeight: 17 } : text.caption2;
  const barHeight = Math.max(55, 19 + 2 + tabLabel.lineHeight + 16);
  // The keyboard covers the tab bar; the page takes its place while a field is focused.
  const editing = useKeyboardCover() > 0;
  const items = tabs.map(([key]) => ({ key, label: t[key] }));
  return (
    <View layout={{ flex: 1 }} style={{ background: c.background }}>
      <Page key={tab}>
        {tab === "home" ? (
          <Home />
        ) : tab === "insights" ? (
          <Analytics />
        ) : tab === "cards" ? (
          <Cards />
        ) : tab === "payments" ? (
          <Payments />
        ) : (
          <Profile />
        )}
      </Page>
      {editing ? null : (
        <View
          layout={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: Math.max(inset.bottom, 8) }}
        >
          <Tabs.Root
            value={tab}
            onValueChange={(v) => setTab(v as Tab)}
            variant={material === "glass" ? "glass" : "pill"}
            items={items}
            styles={{
              list: () => ({ layout: { height: barHeight }, style: { cornerRadius: 28 } }),
              tab: () => ({ layout: { height: barHeight, paddingHorizontal: 0, gap: 2 } }),
              label: () => ({ text: { fontSize: tabLabel.fontSize, lineHeight: tabLabel.lineHeight } }),
            }}
          >
            <Tabs.List>
              {tabs.map(([key, symbol], i) => (
                <Tabs.Tab tab={items[i]!} key={key}>
                  <Icon symbol={symbol} size={19} color={key === tab ? c.accent : c.muted} />
                  <Tabs.Label>{t[key]}</Tabs.Label>
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.Root>
        </View>
      )}
    </View>
  );
}

function Home() {
  const t = useCopy();
  const bank = useBank();
  const nav = useNavigation<Navigation>();
  const {
    tokens: { colors: c },
    scheme,
  } = useTheme();
  const account = accounts[bank.currency];
  const [whole, fraction] = money(account.balance, bank.currency).split(".");
  const stats = spending(bank.currency);
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const recent = ledger
    .filter((tx) => bank.currency === "EUR" || tx.currency === bank.currency)
    .filter((tx) =>
      [t[tx.merchant], t[tx.category], tx.currency].some((text) =>
        text.toLowerCase().includes(term),
      ),
    )
    .slice(0, 3);
  const actions = [
    { label: t.add, icon: "plus", run: () => nav.navigate("Amount", { mode: "add" }) },
    {
      label: t.move,
      icon: "arrow.left.arrow.right",
      run: () => nav.navigate("Amount", { mode: "move" }),
    },
    {
      label: t.details,
      icon: "list.bullet.rectangle",
      run: () => bank.show("accountDetails", nav),
    },
    { label: t.more, icon: "ellipsis", run: () => bank.show("more", nav) },
  ];
  return (
    <>
      <Row gap={8}>
        <PressableFeedback.Root label={t.profile} onPress={() => bank.setTab("profile")}>
          <Avatar.Root decorative name={t.person} size="md" />
        </PressableFeedback.Root>
        <View layout={{ flex: 1 }}>
          <SearchField.Root
            label={t.search}
            placeholder={t.searchShort}
            clearLabel={t.clear}
            value={query}
            onValueChange={setQuery}
            onSubmit={() => nav.navigate("History", { query })}
            styles={{ surface: () => ({ style: { cornerRadius: 24, background: c.default } }) }}
          />
        </View>
        <GlyphButton
          label={t.analytics}
          icon="chart.bar.xaxis"
          onPress={() => bank.setTab("insights")}
        />
        <GlyphButton label={t.cards} icon="creditcard" onPress={() => bank.setTab("cards")} />
      </Row>
      <View
        layout={{ padding: 18, gap: 12, overflow: "hidden" }}
        style={{
          cornerRadius: 24,
          cornerCurve: "continuous",
          background: {
            type: "linear-gradient",
            colors:
              scheme === "dark"
                ? ["#133E7E", "#142C53", "#101725"]
                : ["#104D9C", "#163B70", "#132644"],
            start: { x: 0, y: 0 },
            end: { x: 1, y: 1 },
          },
        }}
      >
        <Contours color="#ACCDFF36" />
        <Row spread>
          <Type variant="headline" color="#FFFFFF" bold>
            {t.brand}
          </Type>
          <Button.Root
            label={t.accounts}
            size="sm"
            trailingIcon="chevron.down"
            variant="tertiary"
            onPress={() => bank.show("accounts", nav)}
            styles={{
              root: () => ({ style: { cornerRadius: 20, background: "#DBE9FF" } }),
              label: () => ({ text: { color: "#173661" } }),
              trailing: () => ({ text: { color: "#173661" } }),
            }}
          />
        </Row>
        <View layout={{ gap: 2 }}>
          <Type variant="footnote" color="#DAE8FF">
            {t[account.label]}
          </Type>
          <View layout={{ flexDirection: "row", alignItems: "baseline" }}>
            <Text fontSize={42} lineHeight={52} fontWeight="bold" color="#FFFFFF">
              {whole}
            </Text>
            <Text fontSize={27} fontWeight="medium" color="#DBE9FF">
              {"." + fraction}
            </Text>
          </View>
        </View>
        <Row spread gap={4}>
          {actions.map((a) => (
            <View key={a.label} layout={{ alignItems: "center", flex: 1, gap: 4 }}>
              <IconButton.Root
                label={a.label}
                icon={a.icon}
                variant="tertiary"
                onPress={a.run}
                styles={{
                  root: () => ({ style: { background: "#DBE9FF" } }),
                  icon: () => ({ text: { color: "#173661" } }),
                }}
              />
              <Type variant="caption1" color="#FFFFFF">
                {a.label}
              </Type>
            </View>
          ))}
        </Row>
      </View>
      <Group>
        <Row spread>
          <Type variant="title3">{t.recent}</Type>
          <Link label={t.seeAll} onPress={() => nav.navigate("History", { query })} />
        </Row>
        {!recent.length && (
          <Type variant="footnote" color={c.muted}>
            {t.noResults}
          </Type>
        )}
        {recent.map((tx) => (
          <TransactionRow
            key={tx.id}
            tx={tx}
            onPress={() => {
              bank.setTransaction(tx);
              bank.show("transaction", nav);
            }}
          />
        ))}
      </Group>
      {bank.widgets.monthly && (
        <Group>
          <Row spread>
            <Type variant="headline">{t.monthly}</Type>
            <GlyphButton
              label={t.analytics}
              icon="arrow.up.right"
              onPress={() => bank.setTab("insights")}
            />
          </Row>
          <Type variant="title1">{money(stats.spent, bank.currency)}</Type>
          <Sparkline.Root
            label={t.monthly}
            values={runningTotal(stats.bars)}
            variant="area"
            layout={{ width: "100%" }}
            height={48}
          />
        </Group>
      )}
      {bank.widgets.watchlist && (
        <Group>
          <Type variant="headline">{t.watchlist}</Type>
          {[
            { label: t.fxEuro, price: t.fxEuroRate, delta: t.up, color: c.success, trend: [1.0791, 1.0803, 1.0798, 1.0816, 1.0809, 1.0827, 1.0842] },
            { label: t.fxPound, price: t.fxPoundRate, delta: t.down, color: c.danger, trend: [1.2041, 1.2036, 1.2044, 1.2027, 1.2019, 1.2022, 1.2008] },
          ].map((row) => (
            <Row key={row.label} spread>
              <View layout={{ gap: 2, flex: 1 }}>
                <Type variant="subheadline" bold>
                  {row.label}
                </Type>
                <Type variant="caption1" color={c.muted}>
                  {row.price}
                </Type>
              </View>
              <Sparkline.Root label={format(t.rateTrend, { pair: row.label })} values={row.trend} tone="auto" />
              <View layout={{ width: 64, alignItems: "flex-end" }}>
                <Type variant="subheadline" color={row.color} bold>
                  {row.delta}
                </Type>
              </View>
            </Row>
          ))}
        </Group>
      )}
      <Button.Root
        label={t.widgets}
        icon="plus"
        variant="tertiary"
        onPress={() => bank.show("widgets", nav)}
      />
    </>
  );
}

function runningTotal(values: readonly number[]) {
  let total = 0;
  return values.map((value) => (total += value));
}

function Analytics() {
  const t = useCopy();
  const bank = useBank();
  const nav = useNavigation<Navigation>();
  const [weekly, setWeekly] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const {
    tokens: { colors: c, chart },
  } = useTheme();
  const stats = spending(bank.currency, weekly);
  const month = spending(bank.currency);
  const formatMoney = (value: number) => money(value, bank.currency);
  // The running total of the period, one point per day.
  const days = stats.bars.length;
  const firstDay = 29 - days;
  const categories = Array.from({ length: days }, (_, i) => format(t.dateFormat, { day: firstDay + i }));
  const series = [{ key: "spent", label: t.spentSoFar, values: runningTotal(stats.bars) }];
  const slices = categorySpending(bank.currency).map((entry) => ({ key: entry.key, label: t[entry.key], value: entry.value }));
  const months = t.monthsShort.split(",");
  const monthly = monthlySpending(bank.currency);
  const income = weeklyTrend(stats.income, [0.82, 0.9, 0.86, 0.95, 1.02, 0.97, 1]);
  const net = weeklyTrend(Math.max(stats.net, 1), [1.18, 0.96, 1.08, 0.88, 0.92, 1.04, 1]);
  return (
    <>
      <Type variant="largeTitle">{t.analytics}</Type>
      <Row spread>
        <Button.Root
          label={t[accounts[bank.currency].label]}
          trailingIcon="chevron.down"
          variant="tertiary"
          size="sm"
          onPress={() => bank.show("accounts", nav)}
        />
        <Button.Root
          label={weekly ? t.week : t.month}
          trailingIcon="chevron.down"
          variant="tertiary"
          size="sm"
          onPress={() => {
            setDay(null);
            setWeekly(!weekly);
          }}
        />
      </Row>
      <Group>
        <Type variant="subheadline" color={c.muted}>
          {day === null ? t.spent : (categories[day] ?? t.spent)}
        </Type>
        <LineChart.Root
          label={t.spent}
          summary={format(t.spendingSummary, { amount: formatMoney(stats.spent), average: formatMoney(stats.average) })}
          categories={categories}
          series={series}
          variant="area"
          endDot
          showYAxis={false}
          height={150}
          maxXLabels={4}
          formatValue={formatMoney}
          selectedIndex={day}
          onSelectionChange={setDay}
          agentId="insights-spending"
          styles={{ value: ({ tokens }) => ({ text: { ...tokens.text.largeTitle, color: tokens.colors.foreground } }) }}
        >
          <LineChart.Value />
          <LineChart.Plot />
          <LineChart.XAxis />
        </LineChart.Root>
        <Type variant="footnote" color={c.muted}>
          {format(t.avg, { amount: money(stats.average, bank.currency) })}
        </Type>
      </Group>
      <Row>
        {[
          { label: t.income, value: stats.income, icon: "arrow.down.left", trend: income, name: t.incomeTrend },
          { label: t.net, value: stats.net, icon: "waveform.path.ecg", trend: net, name: t.netTrend },
        ].map((kpi) => (
          <View key={kpi.label} layout={{ flex: 1 }}>
            <Group>
              <Row spread>
                <Icon symbol={kpi.icon} size={18} color={c.accent} />
                <Sparkline.Root label={kpi.name} values={kpi.trend} variant="area" tone="auto" size="sm" />
              </Row>
              <Type variant="footnote" color={c.muted}>
                {kpi.label}
              </Type>
              <Type variant="title3">{money(kpi.value, bank.currency)}</Type>
            </Group>
          </View>
        ))}
      </Row>
      <Group>
        <Type variant="headline">{t.whereItWent}</Type>
        <RingChart.Root
          label={t.categories}
          data={slices}
          totalLabel={t.spent}
          formatValue={formatMoney}
          agentId="insights-categories"
        />
      </Group>
      <Group>
        <Type variant="headline">{t.lastMonths}</Type>
        <BarChart.Root
          label={t.lastMonths}
          summary={format(t.monthlySummary, { amount: formatMoney(monthly.at(-1) ?? 0) })}
          categories={months}
          series={[{ key: "spent", label: t.spent, values: monthly }]}
          formatValue={(value) => compactMoney(value, bank.currency)}
          defaultSelectedIndex={months.length - 1}
          radius={8}
          size="sm"
          showValues
          showValueAxis={false}
          agentId="insights-months"
          styles={{ grid: () => ({ style: { borderColor: chart.grid } }) }}
        />
      </Group>
      <Group>
        <Row spread>
          <Type variant="headline">{t.budget}</Type>
          <Badge.Root
            label={month.spent <= stats.limit ? t.onTrack : t.overBudget}
            intent={month.spent <= stats.limit ? "success" : "warning"}
          />
        </Row>
        <Type variant="title3">
          {format(t.remaining, { amount: money(stats.limit - month.spent, bank.currency) })}
        </Type>
        <Progress.Root label={t.budget} value={month.spent} max={stats.limit}>
          <Progress.Track />
        </Progress.Root>
        <Type variant="caption1" color={c.muted}>
          {format(t.used, {
            spent: money(month.spent, bank.currency),
            limit: money(stats.limit, bank.currency),
          })}
        </Type>
      </Group>
      <Button.Root
        label={t.transactions}
        variant="secondary"
        fullWidth
        onPress={() => nav.navigate("History")}
      />
    </>
  );
}

function Cards() {
  const t = useCopy();
  const bank = useBank();
  const nav = useNavigation<Navigation>();
  const {
    tokens: { colors: c },
  } = useTheme();
  const selected = paymentCards[bank.card]!;
  const frozen = !!bank.frozen[bank.card];
  return (
    <>
      <Type variant="largeTitle">{t.cards}</Type>
      <SegmentedControl.Root
        label={t.cards}
        value={String(bank.card)}
        onValueChange={(v) => bank.setCard(Number(v))}
        options={paymentCards.map((card, i) => ({ value: String(i), label: t[card.name] }))}
      />
      <View
        layout={{ height: 206, padding: 22, justifyContent: "space-between", overflow: "hidden" }}
        style={{
          background: {
            type: "linear-gradient",
            colors: [...selected.colors],
            start: { x: 0, y: 0 },
            end: { x: 1, y: 1 },
          },
          cornerRadius: 22,
          cornerCurve: "continuous",
        }}
      >
        <Contours color="#D3EAFF67" />
        <Row spread>
          <Type variant="title2" color="#FFFFFF">
            {t.brand}
          </Type>
          <Icon symbol="wave.3.right" color="#FFFFFF" size={22} />
        </Row>
        <View layout={{ gap: 5 }}>
          <Type variant="title2" color="#FFFFFF">
            {"••••   " + selected.digits}
          </Type>
          <Type variant="footnote" color="#DFEBFF">
            {t.person}
          </Type>
        </View>
      </View>
      <Row spread>
        <Type variant="headline">{t[selected.kind]}</Type>
        <Badge.Root label={frozen ? t.frozen : t.active} intent={frozen ? "warning" : "success"} />
      </Row>
      <Group>
        <Switch.Root
          label={t.freeze}
          value={frozen}
          onValueChange={(v) =>
            bank.setFrozen(bank.frozen.map((old, i) => (i === bank.card ? v : old)))
          }
        />
      </Group>
      <ListSection.Root>
        <ListRow.Root
          itemKey="limit"
          icon="speedometer"
          iconFallback={symbolFallback("speedometer")}
          label={t.limits}
          detail={t.limitAmount}
          accessory="chevron"
          onPress={() => bank.show("limits", nav)}
        />
        <ListRow.Root
          itemKey="details"
          icon="rectangle.and.text.magnifyingglass"
          iconFallback={symbolFallback("rectangle.and.text.magnifyingglass")}
          label={t.cardDetails}
          accessory="chevron"
          onPress={() => bank.show("cardDetails", nav)}
        />
      </ListSection.Root>
      <Type variant="footnote" color={c.muted}>
        {format(t.cardFormat, { kind: t[selected.name], digits: selected.digits })}
      </Type>
    </>
  );
}

function Payments() {
  const t = useCopy();
  const nav = useNavigation<Navigation>();
  return (
    <>
      <Type variant="largeTitle">{t.payments}</Type>
      <ListSection.Root>
        <ListRow.Root
          itemKey="move"
          label={t.movement}
          description={t.transferHelp}
          icon="arrow.left.arrow.right"
          accessory="chevron"
          onPress={() => nav.navigate("Amount", { mode: "move" })}
        />
        <ListRow.Root
          itemKey="add"
          label={t.add}
          description={t.addHelp}
          icon="plus"
          accessory="chevron"
          onPress={() => nav.navigate("Amount", { mode: "add" })}
        />
        <ListRow.Root
          itemKey="history"
          label={t.transactions}
          icon="clock"
          iconFallback={symbolFallback("clock")}
          accessory="chevron"
          onPress={() => nav.navigate("History")}
        />
      </ListSection.Root>
    </>
  );
}
function Profile() {
  const t = useCopy();
  const bank = useBank();
  const {
    scheme,
    tokens: { colors: c },
  } = useTheme();
  const prefs = useSettings();
  return (
    <>
      <Type variant="largeTitle">{t.profile}</Type>
      <Group>
        <Row>
          <Avatar.Root name={t.person} />
          <View>
            <Type variant="headline">{t.person}</Type>
            <Type variant="footnote" color={c.muted}>
              {t.demoOnly}
            </Type>
          </View>
        </Row>
      </Group>
      <Group>
        <Type variant="headline">{t.preferences}</Type>
        <Switch.Root
          label={t.scheme}
          value={scheme === "dark"}
          onValueChange={(v) => settings.setScheme(v ? "dark" : "light")}
        />
        <Switch.Root
          label={t.glass}
          value={prefs.glass}
          onValueChange={(v) => settings.setGlass(v)}
        />
      </Group>
      <Button.Root label={t.catalog} variant="secondary" onPress={bank.exit} />
    </>
  );
}
