import { useState } from "react";
import { Text, View, ScrollView, ScrollViewContent, useSafeAreaInsets } from "nitro-ui-renderer";
import { useNavigation, useRoute } from "nitro-ui-navigation";
import { Button } from "nitro-blocks/button";
import { Checkbox } from "nitro-blocks/checkbox";
import { EmptyState } from "nitro-blocks/empty-state";
import { IconButton } from "nitro-blocks/icon-button";
import { ListRow, ListSection } from "nitro-blocks/list-row";
import { SearchField } from "nitro-blocks/search-field";
import { Select } from "nitro-blocks/select";
import { Sheet } from "nitro-blocks/sheet";
import { Switch } from "nitro-blocks/switch";
import { useTheme } from "nitro-blocks/theme";
import { format } from "../i18n";
import { useCopy } from "./copy";
import {
  accounts,
  currencies,
  enterDigit,
  ledger,
  money,
  paymentCards,
  type Currency,
} from "./ledger";
import { useBank, type BankRoutes, type Navigation } from "./state";
import { GlyphButton, Group, Page, Row, TransactionRow, Type } from "./ui";

function Back() {
  const t = useCopy();
  const nav = useNavigation<Navigation>();
  return (
    <GlyphButton
      label={t.back}
      icon="chevron.left"
      onPress={() => (nav.canGoBack() ? nav.goBack() : nav.navigate("Dashboard"))}
    />
  );
}
export function History() {
  const t = useCopy();
  const bank = useBank();
  const nav = useNavigation<Navigation>();
  const route = useRoute() as { params?: BankRoutes["History"] };
  const [search, setSearch] = useState(route.params?.query ?? "");
  const q = search.trim().toLowerCase();
  const {
    tokens: { colors: c },
  } = useTheme();
  const matches = ledger.filter(
    (tx) =>
      bank.filters.includes(tx.currency) &&
      [t[tx.merchant], t[tx.category], tx.currency].some((v) => v.toLowerCase().includes(q)),
  );
  return (
    <Page>
      <Row spread>
        <Back />
        <GlyphButton
          label={t.filter}
          icon="line.3.horizontal.decrease"
          onPress={() => bank.show("filters", nav)}
        />
      </Row>
      <Type variant="largeTitle">{t.transactions}</Type>
      <SearchField.Root
        label={t.search}
        placeholder={t.search}
        clearLabel={t.clear}
        value={search}
        onValueChange={setSearch}
      />
      {matches.length === 0 ? (
        <EmptyState.Root
          title={t.noResults}
          symbol="magnifyingglass"
          primary={
            <Button.Root
              label={t.reset}
              onPress={() => {
                setSearch("");
                bank.setFilters([...currencies]);
              }}
            />
          }
        />
      ) : (
        <Group>
          {matches.map((tx) => (
            <View key={tx.id} layout={{ gap: 3 }}>
              <TransactionRow
                tx={tx}
                onPress={() => {
                  bank.setTransaction(tx);
                  bank.show("transaction", nav);
                }}
              />
              <View layout={{ height: 0.5, marginLeft: 48 }} style={{ background: c.separator }} />
            </View>
          ))}
        </Group>
      )}
    </Page>
  );
}

export function AmountEntry() {
  const t = useCopy();
  const bank = useBank();
  const nav = useNavigation<Navigation>();
  const route = useRoute() as { params?: BankRoutes["Amount"] };
  const mode = route.params?.mode ?? "move";
  const {
    tokens: { colors: c },
  } = useTheme();
  const [value, setValue] = useState("0");
  const [repeat, setRepeat] = useState(false);
  const [category, setCategory] = useState("general");
  const account = accounts[bank.currency];
  const amount = Math.round(Number(value) * 100);
  const allowed = amount > 0 && (mode === "add" || amount <= account.balance);
  const symbol = money(0, bank.currency).slice(0, 1);
  // A key that can't change the amount (a third decimal, a second point, deleting "0") stays silent.
  const keyHaptic = (key: string) => (enterDigit(value, key) === value ? "none" : undefined);
  return (
    <Page>
      <Row spread>
        <Back />
        <Type variant="headline">{mode === "add" ? t.add : t.movement}</Type>
        <View layout={{ width: 44 }} />
      </Row>
      <View layout={{ alignItems: "center", paddingVertical: 16, gap: 4 }}>
        <Text fontSize={48} lineHeight={58} fontWeight="bold" color={c.foreground}>
          {symbol + value}
        </Text>
        <Type
          variant="footnote"
          color={amount > account.balance && mode === "move" ? c.danger : c.muted}
        >
          {format(t.available, { amount: money(account.balance, bank.currency) })}
        </Type>
      </View>
      <Group>
        <Switch.Root label={t.cycle} value={repeat} onValueChange={setRepeat} />
        <Select.Root
          label={t.category}
          placeholder={t.chooseCategory}
          cancelLabel={t.back}
          doneLabel={t.close}
          value={category}
          onValueChange={(v) => setCategory(v ?? "general")}
          items={["general", "savings", "travel"].map((key) => ({
            key,
            label: t[key as "general" | "savings" | "travel"],
          }))}
        />
      </Group>
      <Button.Root
        label={t.next}
        fullWidth
        disabled={!allowed}
        size="lg"
        onPress={() => {
          bank.setReview(
            [
              format(t.amountReview, {
                amount: money(amount, bank.currency),
                category: t[category as "general" | "savings" | "travel"],
              }),
              repeat ? t.scheduled : t.once,
            ].join(" · "),
          );
          bank.show("review", nav);
        }}
      />
      <View layout={{ gap: 4 }}>
        {[
          ["1", "2", "3"],
          ["4", "5", "6"],
          ["7", "8", "9"],
          [".", "0", "delete"],
        ].map((row, i) => (
          <Row key={i} gap={6}>
            {row.map((key) => (
              <View key={key} layout={{ flex: 1, alignItems: "stretch" }}>
                {key === "delete" ? (
                  <IconButton.Root
                    label={t.deleteDigit}
                    icon="delete.left"
                    variant="ghost"
                    haptic={keyHaptic(key)}
                    layout={{ alignSelf: "center" }}
                    onPress={() => setValue((v) => enterDigit(v, key))}
                  />
                ) : (
                  <Button.Root
                    label={key}
                    variant="ghost"
                    fullWidth
                    haptic={keyHaptic(key)}
                    styles={{
                      label: () => ({
                        text: { fontSize: 24, lineHeight: 31, color: c.foreground },
                      }),
                    }}
                    onPress={() => setValue((v) => enterDigit(v, key))}
                  />
                )}
              </View>
            ))}
          </Row>
        ))}
      </View>
    </Page>
  );
}

export function BankPanel() {
  const bank = useBank();
  const t = useCopy();
  const [draft, setDraft] = useState<Currency[]>(bank.filters);
  const {
    tokens: { colors: c },
  } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const card = paymentCards[bank.card]!;
  const tx = bank.transaction;
  const panel = bank.panel;
  const details =
    panel === "cardDetails"
      ? [
          [t.cardholder, t.person],
          [t.number, card.digits],
          [t.expiry, t.expiryValue],
        ]
      : panel === "limits"
        ? [[t.dailyLimit, t.limitAmount]]
        : panel === "accountDetails"
          ? [
              [t.personal, t[accounts[bank.currency].label]],
              [t.balance, money(accounts[bank.currency].balance, bank.currency)],
              [t.currency, bank.currency],
            ]
          : panel === "transaction"
            ? [
                [t.merchant, t[tx.merchant]],
                [t.category, t[tx.category]],
                [
                  t.date,
                  format(t.dateTime, {
                    date: format(t.dateFormat, { day: tx.day }),
                    time: tx.time,
                  }),
                ],
                [t.paid, money(tx.eur)],
                [t.original, money(tx.cents, tx.currency)],
              ]
            : [];
  return (
    <Sheet.Content>
      <Sheet.Handle />
      <Sheet.Title />
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent layout={{ gap: 14 }}>
          {panel === "filters" &&
            currencies.map((code) => (
              <Checkbox.Root
                key={code}
                label={code}
                hint={t[accounts[code].label]}
                value={draft.includes(code)}
                onValueChange={(v) =>
                  setDraft((old) => (v ? [...old, code] : old.filter((x) => x !== code)))
                }
              />
            ))}
          {panel === "more" && (
            <ListSection.Root>
              <ListRow.Root
                itemKey="profile"
                label={t.profile}
                icon="person.crop.circle"
                accessory="chevron"
                onPress={() => {
                  bank.setTab("profile");
                  bank.close();
                }}
              />
              <ListRow.Root
                itemKey="catalog"
                label={t.catalog}
                icon="square.grid.2x2"
                accessory="chevron"
                onPress={bank.exit}
              />
            </ListSection.Root>
          )}
          {panel === "accounts" && (
            <ListSection.Root>
              {currencies.map((code) => (
                <ListRow.Root
                  itemKey={code}
                  key={code}
                  label={t[accounts[code].label]}
                  detail={money(accounts[code].balance, code)}
                  accessory={code === bank.currency ? "checkmark" : "chevron"}
                  onPress={() => {
                    bank.setCurrency(code);
                    bank.close();
                  }}
                />
              ))}
            </ListSection.Root>
          )}
          {panel === "widgets" &&
            (["monthly", "watchlist"] as const).map((key) => (
              <Switch.Root
                key={key}
                label={t[key]}
                value={bank.widgets[key]}
                onValueChange={(v) => bank.setWidgets({ ...bank.widgets, [key]: v })}
              />
            ))}
          {panel === "review" && (
            <>
              <Type variant="title2">{bank.review}</Type>
              <Type variant="footnote" color={c.muted}>
                {t.demoOnly}
              </Type>
            </>
          )}
          {details.map(([label, value]) => (
            <Row key={label} spread>
              <Type variant="subheadline" color={c.muted}>
                {label!}
              </Type>
              <Type variant="subheadline" bold>
                {value!}
              </Type>
            </Row>
          ))}
        </ScrollViewContent>
      </ScrollView>
      <Sheet.Footer>
        <Button.Root
          fullWidth
          label={panel === "filters" ? t.apply : t.close}
          onPress={() => {
            if (panel === "filters") bank.setFilters(draft);
            bank.close();
          }}
        />
      </Sheet.Footer>
      <View layout={{ height: bottom }} />
    </Sheet.Content>
  );
}
