import { useState } from "react";
import { Button } from "nitro-blocks/button";
import { SlideToConfirm, slideToConfirmPrimitive } from "nitro-blocks/slide-to-confirm";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "Confirm a transfer: slide the thumb to the end to send it, then reset the demo.",
    slide: "Slide to send",
    hint: "Double-tap to send the demo transfer.",
    pending: "Sending",
    success: "Sent",
    error: "Try again",
    reset: "Reset demo",
  },
});

export default function SlideToConfirmDemo() {
  const t = useStrings(strings);
  const [api] = useState(slideToConfirmPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <SlideToConfirm.Root
          api={api}
          label={t.slide}
          hint={t.hint}
          pendingLabel={t.pending}
          successLabel={t.success}
          errorLabel={t.error}
          onConfirm={({ signal }) =>
            new Promise<boolean>((resolve) => {
              const abort = () => {
                clearTimeout(timer);
                resolve(false);
              };
              const timer = setTimeout(() => {
                signal.removeEventListener("abort", abort);
                resolve(true);
              }, 450);
              signal.addEventListener("abort", abort, { once: true });
            })
          }
        />
        <Button.Root
          label={t.reset}
          variant="secondary"
          onPress={() => {
            api.current?.reset();
          }}
        />
      </DemoSection>
    </DemoPage>
  );
}
