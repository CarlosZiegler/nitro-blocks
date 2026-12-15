import { useMemo, useState } from "react";
import { ExampleSupport } from "app-examplesupport";
import { useNavigation, type StackNavigationProp } from "nitro-ui-navigation";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { ActivityList } from "nitro-blocks/activity-list";
import { AmountField, formatMoney } from "nitro-blocks/amount-field";
import { Button } from "nitro-blocks/button";
import {
  PasscodeLock,
  type PasscodeAttemptFailure,
  type VerifyPasscode,
} from "nitro-blocks/passcode-lock";
import { SlideToConfirm } from "nitro-blocks/slide-to-confirm";
import { SummaryList } from "nitro-blocks/summary-list";
import { textStyle, useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { dollars, walletActivity } from "./wallet-data";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A wallet: the balance, a transfer and the recent activity it adds.",
    components: "Back to components",
    balance: "Available balance",
    activity: "Recent activity",
    empty: "No activity yet",
    today: "Today",
    yesterday: "Yesterday",
    bakery: "Juniper Bakery",
    deposit: "Direct deposit",
    exchange: "Currency exchange",
    transit: "Harbor Transit",
    pending: "Pending",
    cancelled: "Cancelled",
    send: "Send money",
    amount: "Amount to send",
    next: "Review transfer",
    back: "Back",
    cancel: "Cancel",
    review: "Review transfer",
    recipient: "Recipient",
    person: "Avery Quinn",
    fee: "Transfer fee",
    total: "Total to send",
    slide: "Slide to authorize",
    slideHint: "Double-tap to continue to authorization.",
    pendingLabel: "Opening authorization",
    success: "Ready to authorize",
    error: "Try again",
    authorise: "Authorize transfer",
    hint: "Demo code · 2468",
    sent: "Transfer complete",
    return: "Back to wallet",
    biometricReason: "Authorize the wallet demo",
  },
});

const support = new ExampleSupport();
const verify: VerifyPasscode = (digits) =>
  digits.length === 4 && digits[0] === 2 && digits[1] === 4 && digits[2] === 6 && digits[3] === 8;
const balance = 246820;
const fee = 75;
type Stage = "wallet" | "amount" | "review" | "passcode" | "sent";

function authenticateBiometrics(reason: string, cancel: string, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const abort = () => {
      support.cancelWalletBiometrics();
      resolve(false);
    };
    signal.addEventListener("abort", abort, { once: true });
    support.requestWalletBiometrics(reason, cancel, (matched) => {
      signal.removeEventListener("abort", abort);
      resolve(matched);
    });
  });
}

export default function ActivityListDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const navigation = useNavigation<StackNavigationProp<CatalogRoutes>>();
  const insets = useSafeAreaInsets();
  const [attempts, setAttempts] = useState<PasscodeAttemptFailure>({ attempts: 0, lockedUntil: 0 });
  const [stage, setStage] = useState<Stage>("wallet");
  const [amount, setAmount] = useState(0);
  const [available, setAvailable] = useState(balance);
  const [transfers, setTransfers] = useState<{ id: string; minorUnits: number }[]>([]);
  const sections = useMemo(() => {
    const [today, ...rest] = walletActivity(t);
    return [
      {
        ...today,
        items: [
          ...transfers.map((item) => ({
            id: item.id,
            title: t.person,
            logo: "A",
            amount: dollars(-item.minorUnits),
            status: "completed" as const,
          })),
          ...today.items,
        ],
      },
      ...rest,
    ];
  }, [t, transfers]);
  const complete = () => {
    setAvailable((value) => value - amount - fee);
    setTransfers((values) => [
      { id: "transfer-" + values.length, minorUnits: amount + fee },
      ...values,
    ]);
    setAttempts({ attempts: 0, lockedUntil: 0 });
    setStage("sent");
  };

  return (
    <View
      layout={{ flex: 1, paddingTop: insets.top }}
      style={{ background: tokens.colors.background }}
    >
      <View
        layout={{
          paddingLeft: insets.left + tokens.spacing.gutter,
          paddingRight: insets.right + tokens.spacing.gutter,
          paddingVertical: tokens.spacing.xs,
        }}
      >
        <Button.Root
          label={t.components}
          variant="secondary"
          layout={{ alignSelf: "flex-start", minHeight: 48 }}
          onPress={() => {
            if (navigation.getState().index > 0) navigation.goBack();
            else navigation.replace("Catalog");
          }}
        >
          <Button.Label>{`← ${t.components}`}</Button.Label>
        </Button.Root>
      </View>
      <DemoPage key={stage}>
        {stage === "wallet" && (
          <DemoSection title={t.example} description={t.exampleNote}>
            <View
              layout={{ gap: tokens.spacing.xs, padding: tokens.spacing.lg }}
              style={{ background: tokens.colors.default, cornerRadius: tokens.radius.card }}
            >
              <Text {...textStyle(tokens, "callout", tokens.colors.muted)}>{t.balance}</Text>
              <Text {...textStyle(tokens, "largeTitle")}>{formatMoney(dollars(available))}</Text>
            </View>
            <Button.Root
              label={t.send}
              onPress={() => {
                setAmount(0);
                setStage("amount");
              }}
            />
            <ActivityList.Root
              label={t.activity}
              sections={sections}
              emptyLabel={t.empty}
              layout={{ height: 312 }}
            />
          </DemoSection>
        )}
        {stage === "amount" && (
          <DemoSection title={t.send}>
            <AmountField.Root
              label={t.amount}
              currency="USD"
              value={amount}
              onValueChange={setAmount}
              limit={Math.max(0, available - fee)}
              quickAmounts={[1000, 2500, 5000]}
            />
            <Button.Root
              label={t.next}
              disabled={amount === 0 || amount + fee > available}
              onPress={() => setStage("review")}
            />
            <Button.Root label={t.cancel} variant="ghost" onPress={() => setStage("wallet")} />
          </DemoSection>
        )}
        {stage === "review" && (
          <DemoSection title={t.review}>
            <SummaryList.Root
              label={t.review}
              items={[
                { id: "recipient", label: t.recipient, value: t.person },
                { id: "amount", label: t.amount, value: dollars(amount) },
                { id: "fee", label: t.fee, value: dollars(fee) },
                { id: "total", label: t.total, kind: "total", value: dollars(amount + fee) },
              ]}
            />
            <SlideToConfirm.Root
              label={t.slide}
              hint={t.slideHint}
              pendingLabel={t.pendingLabel}
              errorLabel={t.error}
              successLabel={t.success}
              onConfirm={() => setStage("passcode")}
            />
            <Button.Root label={t.back} variant="ghost" onPress={() => setStage("amount")} />
          </DemoSection>
        )}
        {stage === "passcode" && (
          <DemoSection title={t.authorise} description={t.hint}>
            <PasscodeLock.Root
              label={t.authorise}
              length={4}
              verify={verify}
              failedAttempts={attempts.attempts}
              lockedUntil={attempts.lockedUntil}
              onAttemptFailed={setAttempts}
              onComplete={complete}
              authenticateBiometrics={(signal) =>
                authenticateBiometrics(t.biometricReason, t.cancel, signal)
              }
            />
            <Button.Root label={t.back} variant="ghost" onPress={() => setStage("review")} />
          </DemoSection>
        )}
        {stage === "sent" && (
          <DemoSection title={t.sent}>
            <Text {...textStyle(tokens, "title2", tokens.colors.success)}>
              {formatMoney(dollars(amount))}
            </Text>
            <Button.Root label={t.return} onPress={() => setStage("wallet")} />
          </DemoSection>
        )}
      </DemoPage>
    </View>
  );
}
