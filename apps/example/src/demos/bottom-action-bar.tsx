import { useMemo, useState } from "react";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { BottomActionBar } from "nitro-blocks/bottom-action-bar";
import { Semantics } from "nitro-blocks/semantics";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "Review a coffee order and pay. Scroll the receipt to see the bar turn to glass.",
    orderTitle: "Your order",
    orderCount: "{count} items",
    details: "Details",
    pay: "Pay",
    paying: "Paying",
    notice: "Taxes calculated at checkout.",
    add: "Add a service",
    busy: "Toggle paying",
    detailsOpened: "Details opened",
    paidAmount: "Paid {amount}",
    idle: "Ready to pay",
    rollingTotalTitle: "Rolling total",
    rollingTotalDescription: "Add table service to see the total update.",
    statesTitle: "States",
    statesDescription: "Toggle the paying state to see the spinner.",
    cartItemCoffee: "Flat white",
    cartItemCoffeeNote: "Oat, extra shot",
    cartItemCroissant: "Almond croissant",
    cartItemCroissantNote: "Warmed",
    cartItemTea: "Jasmine tea",
    cartItemTeaNote: "No sugar",
    cartItemCookie: "Chocolate cookie",
    cartItemCookieNote: "Pack of two",
    cartItemBagel: "Everything bagel",
    cartItemBagelNote: "Cream cheese",
    cartItemJuice: "Orange juice",
    cartItemJuiceNote: "Freshly pressed",
    cartItemService: "Table service",
    cartItemServiceNote: "Added",
  },
});

type CartLine = { key: string; title: string; subtitle: string; price: number };

const baseCart: readonly {
  key: string;
  title: keyof (typeof strings)["en"];
  subtitle: keyof (typeof strings)["en"];
  price: number;
}[] = [
  { key: "coffee", title: "cartItemCoffee", subtitle: "cartItemCoffeeNote", price: 4 },
  { key: "croissant", title: "cartItemCroissant", subtitle: "cartItemCroissantNote", price: 3 },
  { key: "tea", title: "cartItemTea", subtitle: "cartItemTeaNote", price: 3 },
  { key: "cookie", title: "cartItemCookie", subtitle: "cartItemCookieNote", price: 2 },
  { key: "bagel", title: "cartItemBagel", subtitle: "cartItemBagelNote", price: 5 },
  { key: "juice", title: "cartItemJuice", subtitle: "cartItemJuiceNote", price: 4 },
];

function usd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function BottomActionBarDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [extra, setExtra] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>(s.idle);
  const cart = useMemo<CartLine[]>(() => {
    const rows = baseCart.map((line) => ({
      key: line.key,
      title: s[line.title],
      subtitle: s[line.subtitle],
      price: line.price,
    }));
    for (let n = 1; n <= extra; n += 1) {
      rows.push({
        key: `service-${n}`,
        title: s.cartItemService,
        subtitle: s.cartItemServiceNote,
        price: 6,
      });
    }
    return rows;
  }, [s, extra]);

  const total = cart.reduce((sum, line) => sum + line.price, 0);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <View
          layout={{
            height: 460,
            marginHorizontal: -tokens.spacing.gutter,
            borderWidth: 1,
          }}
          style={{
            background: tokens.colors.background,
            borderColor: tokens.colors.separator,
            cornerRadius: tokens.radius.card,
            cornerCurve: "continuous",
          }}
        >
          <ScrollView layout={{ flex: 1 }} style={{ background: tokens.colors.background }}>
            <ScrollViewContent
              layout={{
                paddingHorizontal: tokens.spacing.gutter,
                paddingTop: tokens.spacing.md,
                paddingBottom: 140,
                gap: tokens.spacing.sm,
              }}
            >
              <Semantics role="text" heading label={s.orderTitle}>
                <Text {...textStyle(tokens, "title3")} fontWeight="bold">
                  {s.orderTitle}
                </Text>
              </Semantics>
              <Text {...muted}>{format(s.orderCount, { count: cart.length })}</Text>
              <View layout={{ gap: tokens.spacing.sm, paddingTop: tokens.spacing.sm }}>
                {cart.map((line) => (
                  <View
                    key={line.key}
                    layout={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: tokens.spacing.sm,
                      paddingHorizontal: tokens.spacing.md,
                      gap: tokens.spacing.md,
                    }}
                    style={{
                      background: tokens.colors.surface,
                      cornerRadius: tokens.radius.md,
                      cornerCurve: "continuous",
                    }}
                  >
                    <View layout={{ flex: 1, gap: tokens.spacing.xxs }}>
                      <Text {...textStyle(tokens, "body")} numberOfLines={1}>
                        {line.title}
                      </Text>
                      <Text {...muted} numberOfLines={1}>
                        {line.subtitle}
                      </Text>
                    </View>
                    <Text {...textStyle(tokens, "body")} fontWeight="semibold">
                      {usd(line.price)}
                    </Text>
                  </View>
                ))}
              </View>
              <Text {...muted} layout={{ paddingTop: tokens.spacing.md }}>
                {status}
              </Text>
            </ScrollViewContent>
          </ScrollView>
          <BottomActionBar.Root
            label={s.orderTitle}
            price={usd(total)}
            subtitle={format(s.orderCount, { count: cart.length })}
            linkLabel={s.details}
            onLink={() => setStatus(s.detailsOpened)}
            actionLabel={s.pay}
            rollingValue={total}
            formatRolling={usd}
            notice={s.notice}
            busy={busy}
            busyLabel={s.paying}
            avoidKeyboard={false}
            safeArea={false}
            onAction={() => setStatus(format(s.paidAmount, { amount: usd(total) }))}
          />
        </View>
      </DemoSection>

      <DemoSection title={s.rollingTotalTitle} description={s.rollingTotalDescription}>
        <Button.Root label={s.add} variant="secondary" onPress={() => setExtra((current) => current + 1)} />
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <Button.Root label={s.busy} variant="ghost" onPress={() => setBusy((current) => !current)} />
      </DemoSection>
    </DemoPage>
  );
}
