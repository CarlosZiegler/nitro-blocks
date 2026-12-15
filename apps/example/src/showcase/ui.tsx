import type { ReactNode } from "react";
import { Text, View, ScrollView, ScrollViewContent, useSafeAreaInsets } from "nitro-ui-renderer";
import { Icon } from "nitro-blocks/icon";
import { IconButton } from "nitro-blocks/icon-button";
import { Card } from "nitro-blocks/card";
import { PressableFeedback } from "nitro-blocks/pressable-feedback";
import { useTheme, textStyle, type TextVariant } from "nitro-blocks/theme";
import { format } from "../i18n";
import { useKeyboardCover } from "../shell/keyboard";
import { useCopy } from "./copy";
import { money, type Transaction } from "./ledger";

export function Type({
  children,
  variant = "body",
  color,
  bold = false,
}: {
  children: string;
  variant?: TextVariant;
  color?: string;
  bold?: boolean;
}) {
  const { tokens } = useTheme();
  return (
    <Text
      {...textStyle(tokens, variant, color)}
      {...(bold ? { fontWeight: "semibold" as const } : {})}
    >
      {children}
    </Text>
  );
}
export function Row({
  children,
  spread = false,
  gap = 10,
}: {
  children: ReactNode;
  spread?: boolean;
  gap?: number;
}) {
  return (
    <View
      layout={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: spread ? "space-between" : "flex-start",
        gap,
      }}
    >
      {children}
    </View>
  );
}
export function Page({ children }: { children: ReactNode }) {
  const { tokens } = useTheme();
  const { top } = useSafeAreaInsets();
  // Ends above a docked keyboard, so the focused field and the final action can scroll into view.
  const keyboard = useKeyboardCover();
  return (
    <View
      layout={{ flex: 1, paddingTop: top, paddingBottom: keyboard }}
      style={{ background: tokens.colors.background }}
    >
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent
          layout={{ gap: 16, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 24 }}
        >
          {children}
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}
export function Group({ children }: { children: ReactNode }) {
  return <Card.Root layout={{ padding: 16, gap: 12 }}>{children}</Card.Root>;
}
export function GlyphButton({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress(): void;
}) {
  return <IconButton.Root label={label} icon={icon} variant="secondary" onPress={onPress} />;
}
export function Link({ label, onPress }: { label: string; onPress(): void }) {
  const { tokens } = useTheme();
  return (
    <PressableFeedback.Root label={label} onPress={onPress}>
      <View layout={{ minHeight: 44, justifyContent: "center" }}>
        <Type variant="subheadline" color={tokens.colors.link} bold>
          {label}
        </Type>
      </View>
    </PressableFeedback.Root>
  );
}
export function Contours({ color }: { color: string }) {
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{ position: "absolute", top: 0, bottom: 0, right: 0, width: 168, overflow: "hidden" }}
    >
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <View
          key={i}
          layout={{
            position: "absolute",
            right: -178 + i * 8,
            top: -118 + i * 8,
            width: 332 - i * 15,
            height: 332 - i * 15,
            borderWidth: 1,
          }}
          style={{ cornerRadius: 180, borderColor: color }}
        />
      ))}
    </View>
  );
}
export function TransactionRow({ tx, onPress }: { tx: Transaction; onPress(): void }) {
  const t = useCopy();
  const {
    tokens: { colors: c },
  } = useTheme();
  const credit = tx.cents > 0;
  const amount = money(tx.eur, "EUR", credit);
  const date = format(t.dateTime, { date: format(t.dateFormat, { day: tx.day }), time: tx.time });
  // Merchant alone doesn't tell two coffees apart: the spoken name carries amount and date too.
  const label = format(t.transactionLabel, {
    merchant: t[tx.merchant],
    amount: tx.currency === "EUR" ? amount : `${amount} (${money(tx.cents, tx.currency)})`,
    date,
  });
  return (
    <PressableFeedback.Root label={label} onPress={onPress} feedback="highlight">
      <View layout={{ minHeight: 57, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          layout={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}
          style={{ background: credit ? c.successSoft : c.surfaceSecondary, cornerRadius: 19 }}
        >
          <Icon
            symbol={tx.symbol}
            size={17}
            color={credit ? c.successSoftForeground : c.foreground}
          />
        </View>
        <View layout={{ flex: 1, gap: 2 }}>
          <Type variant="subheadline" bold>
            {t[tx.merchant]}
          </Type>
          <Type variant="caption1" color={c.muted}>
            {date}
          </Type>
        </View>
        <View layout={{ alignItems: "flex-end", gap: 2 }}>
          <Type variant="subheadline" color={credit ? c.success : c.foreground} bold>
            {amount}
          </Type>
          {tx.currency !== "EUR" && (
            <Type variant="caption1" color={c.muted}>
              {money(tx.cents, tx.currency)}
            </Type>
          )}
        </View>
      </View>
    </PressableFeedback.Root>
  );
}
