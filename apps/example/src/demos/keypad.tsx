import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Keypad } from "nitro-blocks/keypad";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Typing an amount with a decimal key and repeat deletion.",
    i18n: "Accessibility & i18n",
    i18nHint: "In German the decimal key shows a comma.",
    input: "Numeric entry",
    locale: "German decimal separator",
  },
});

export default function KeypadDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [entry, setEntry] = useState("0");
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <Text {...textStyle(tokens, "largeTitle")}>{entry}</Text>
        <Keypad.Root
          label={t.input}
          decimal
          onKeyPress={(key) => {
            if (key === "backspace") setEntry((value) => value.slice(0, -1) || "0");
            else if (key === "decimal")
              setEntry((value) => (value.includes(".") ? value : value + "."));
            else if (typeof key === "number")
              setEntry((value) => (value === "0" ? "" : value.slice(0, 12)) + key);
          }}
        />
      </DemoSection>
      <DemoSection title={t.i18n} description={t.i18nHint}>
        <Keypad.Root label={t.locale} locale="de-DE" decimal onKeyPress={() => {}} />
      </DemoSection>
    </DemoPage>
  );
}
