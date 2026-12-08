import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  createListDataSource,
  List,
  Text,
  View,
  useSafeAreaInsets,
  type ListItem,
  type ListRenderers,
} from "nitro-ui-renderer";
import { Button } from "nitroui-kit/button";
import { ListRow } from "nitroui-kit/list-row";
import { announce } from "nitroui-kit/semantics";
import { textStyle, useTheme } from "nitroui-kit/theme";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    note: "Pull down to check for new transfers, or use the button. VoiceOver hears the result.",
    refresh: "Check now",
    checking: "Checking…",
    added: "{count} new transfers",
    nothingNew: "No new transfers",
    transfer: "Transfer {number}",
    amount: "€{amount}",
    from: "From account {account}",
  },
});

type Transfer = { key: string; number: number; amount: string; account: string };
type Rows = { intro: null; transfer: Transfer };

const makeTransfers = (from: number, count: number): Transfer[] =>
  Array.from({ length: count }, (_, offset) => {
    const number = from + offset;
    return {
      key: `transfer-${number}`,
      number,
      amount: ((number * 7919) % 50000 / 100).toFixed(2),
      account: String(1000 + ((number * 31) % 9000)),
    };
  });

/**
 * Pull to refresh with the renderer's `List` and kit rows: `refreshControl` on a vertical list,
 * one request at a time, a button for people who do not pull, and an announcement of the result.
 */
export function RefreshScreen() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const [transfers, setTransfers] = useState(() => makeTransfers(1, 30));
  const [refreshing, setRefreshing] = useState(false);
  const pending = useRef(false);
  const [source] = useState(() =>
    createListDataSource<Rows>({ isContentEqualByType: { transfer: (a, b) => a.data === b.data } }),
  );
  useLayoutEffect(() => {
    const rows: ListItem<Rows>[] = [{ key: "intro", type: "intro", data: null }];
    for (const transfer of transfers) rows.push({ key: transfer.key, type: "transfer", data: transfer });
    source.replaceData(rows, true);
  }, [source, transfers]);

  const refresh = () => {
    // One request at a time: a second pull or tap while checking does nothing.
    if (pending.current) return;
    pending.current = true;
    setRefreshing(true);
    setTimeout(() => {
      const count = transfers.length % 3 === 0 ? 0 : 2;
      setTransfers((current) => [...makeTransfers(current.length + 1, count).reverse(), ...current]);
      announce(count === 0 ? t.nothingNew : format(t.added, { count }));
      pending.current = false;
      setRefreshing(false);
    }, 1000);
  };

  const renderers = useMemo<ListRenderers<Rows>>(
    () => ({
      intro: () => (
        <View layout={{ gap: tokens.spacing.md, padding: tokens.spacing.gutter }}>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{t.note}</Text>
          <Button.Root label={refreshing ? t.checking : t.refresh} variant="secondary" busy={refreshing} onPress={refresh} />
        </View>
      ),
      transfer: ({ item }) => (
        <View layout={{ paddingHorizontal: tokens.spacing.gutter }}>
          <ListRow.Root
            itemKey={item.data.key}
            label={format(t.transfer, { number: item.data.number })}
            description={format(t.from, { account: item.data.account })}
            detail={format(t.amount, { amount: item.data.amount })}
            icon="arrow.down.left"
            iconTint="success"
          />
        </View>
      ),
    }),
    // The intro shows `refreshing` and its button calls the latest `refresh`.
    [tokens, t, refreshing, transfers],
  );

  return (
    <View layout={{ flex: 1 }} style={{ background: tokens.colors.background }}>
      <List
        dataSource={source}
        renderers={renderers}
        estimatedItemSize={60}
        contentPadding={{ bottom: insets.bottom + tokens.spacing.xl }}
        refreshControl={{ refreshing, onRefresh: refresh, tintColor: tokens.colors.accent }}
      />
    </View>
  );
}
