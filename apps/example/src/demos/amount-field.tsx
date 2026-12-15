import { AmountField } from "nitro-blocks/amount-field";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Sending money from a balance, with quick amounts and a limit.",
    i18n: "Accessibility & i18n",
    i18nHint: "A euro amount in German formatting, without the keypad.",
    amount: "Send amount",
    other: "Euro amount",
    limit: "Available to send · $250.00",
  },
});

export default function AmountFieldDemo() {
  const t = useStrings(strings);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <AmountField.Root
          label={t.amount}
          currency="USD"
          defaultValue={12500}
          limit={25000}
          overLimitLabel={t.limit}
          quickAmounts={[2500, 5000, 10000]}
        />
      </DemoSection>
      <DemoSection title={t.i18n} description={t.i18nHint}>
        <AmountField.Root
          label={t.other}
          currency="EUR"
          locale="de-DE"
          defaultValue={186525}
          showKeypad={false}
        />
      </DemoSection>
    </DemoPage>
  );
}
