import { SummaryList } from "nitro-blocks/summary-list";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { dollars } from "./wallet-data";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "The receipt of a money transfer. Open the fee breakdown, copy the recipient or read about the charge.",
    receipt: "Transfer receipt",
    recipient: "Recipient",
    person: "Avery Quinn",
    amount: "Amount",
    discount: "Transfer credit",
    breakdown: "Fee breakdown",
    network: "Network charge",
    total: "Total",
    info: "About the network charge",
    message: "The network charge is a fixed fee for this fictional transfer.",
    close: "Close",
  },
});

export default function SummaryListDemo() {
  const t = useStrings(strings);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <SummaryList.Root
          label={t.receipt}
          defaultValue={["fees"]}
          items={[
            { id: "recipient", label: t.recipient, value: t.person, copyable: true },
            { id: "amount", label: t.amount, value: dollars(5000) },
            {
              id: "fees",
              label: t.breakdown,
              rows: [
                {
                  id: "network",
                  label: t.network,
                  value: dollars(150),
                  info: {
                    label: t.info,
                    title: t.network,
                    message: t.message,
                    closeLabel: t.close,
                  },
                },
              ],
            },
            { id: "discount", label: t.discount, value: dollars(-75), kind: "discount" },
            { id: "total", label: t.total, value: dollars(5075), kind: "total" },
          ]}
        />
      </DemoSection>
    </DemoPage>
  );
}
