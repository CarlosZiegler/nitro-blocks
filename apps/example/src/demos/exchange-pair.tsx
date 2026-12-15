import { ExchangePair } from "nitro-blocks/exchange-pair";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { dollars, euros } from "./wallet-data";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Converting 200 US dollars to euros at the quoted rate. Swap to read it the other way.",
    variants: "Variants",
    block: "Stacked quote",
    from: "From",
    to: "To",
    swap: "Swap currencies",
    forward: "1 USD = 0.862 EUR",
    reverse: "1 EUR = 1.160 USD",
  },
});

export default function ExchangePairDemo() {
  const t = useStrings(strings);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <ExchangePair.Root
          direction="inline"
          from={dollars(20000)}
          to={euros(17240)}
          fromLabel={t.from}
          toLabel={t.to}
          swapLabel={t.swap}
          rate={t.forward}
          reverseRate={t.reverse}
        />
      </DemoSection>
      <DemoSection title={t.variants} description={t.block}>
        <ExchangePair.Root
          direction="block"
          from={dollars(20000)}
          to={euros(17240)}
          fromLabel={t.from}
          toLabel={t.to}
          swapLabel={t.swap}
          rate={t.forward}
          reverseRate={t.reverse}
        />
      </DemoSection>
    </DemoPage>
  );
}
