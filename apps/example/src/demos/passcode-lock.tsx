import { PasscodeLock } from "nitro-blocks/passcode-lock";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    variants: "Variants",
    createHint: "Create mode: enter a new passcode, then confirm it.",
    unlock: "Unlock wallet",
    hint: "Unlocking a wallet. Demo code · 2468. Three failed attempts lock input for 15 seconds.",
    create: "Create a demo passcode",
  },
});

export default function PasscodeLockDemo() {
  const t = useStrings(strings);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.hint}>
        <PasscodeLock.Root
          label={t.unlock}
          length={4}
          maxAttempts={3}
          lockoutSeconds={15}
          verify={(digits) =>
            digits[0] === 2 && digits[1] === 4 && digits[2] === 6 && digits[3] === 8
          }
        />
      </DemoSection>
      <DemoSection title={t.variants} description={t.createHint}>
        <PasscodeLock.Root label={t.create} length={4} mode="create" save={() => true} />
      </DemoSection>
    </DemoPage>
  );
}
