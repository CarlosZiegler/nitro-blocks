import { useState } from "react";
import { InputOTP, inputOTPPrimitive } from "nitro-blocks/input-otp";
import { FieldError } from "nitro-blocks/field-error";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  exampleHint: "Verifying a phone number with a 6-digit code sent by text message.",
  sizes: "Sizes",
  sizesHint: "4 and 6 digits, small to large; the small one is filled.",
  states: "States",
  statesHint: "An expired code with its error, and a disabled field.",
  controlled: "Controlled",
  controller: "Controller",
  label: "Verification code, 6 digits", hint: "Enter the 6-digit code sent to your phone.",
  pin: "Access code, 4 digits", partialCode: "24", shortCode: "2479", exampleCode: "247918",
  error: "This code has expired. Request a new one.",
  readout: "Digits entered: {count}", complete: "Code complete.",
  focus: "Focus verification code", clear: "Clear verification code", fill: "Fill example code",
} });

export default function InputOTPDemo() {
  const s = useStrings(catalog);
  const [code, setCode] = useState("");
  const [api] = useState(inputOTPPrimitive.createApi);
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleHint}>
        <InputOTP.Root label={s.label} hint={s.hint} defaultValue={s.partialCode} />
      </DemoSection>
      <DemoSection title={s.sizes} description={s.sizesHint}>
        <InputOTP.Root label={s.pin} length={4} size="sm" variant="filled" />
        <InputOTP.Root label={s.label} />
        <InputOTP.Root label={s.pin} length={4} size="lg" defaultValue={s.shortCode} />
      </DemoSection>
      <DemoSection title={s.states} description={s.statesHint}>
        <InputOTP.Root label={s.label} defaultValue={s.exampleCode} error={s.error} />
        <FieldError.Root announce={false}>{s.error}</FieldError.Root>
        <InputOTP.Root label={s.label} disabled />
      </DemoSection>
      <DemoSection title={s.controlled}>
        <InputOTP.Root label={s.label} value={code} onValueChange={setCode} api={api} />
        <FormReadout>{code.length === 6 ? s.complete : format(s.readout, { count: code.length })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller}>
        <DemoRow>
          <FormAction label={s.focus} onPress={() => api.current?.focus()} />
          <FormAction label={s.fill} onPress={() => api.current?.setValue(s.exampleCode)} />
          <FormAction label={s.clear} onPress={() => api.current?.clear()} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
