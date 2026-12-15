import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Select, selectPrimitive, type SelectSize } from "nitro-blocks/select";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    priority: "Priority", priorityHint: "Sets how this task is triaged.",
    placeholder: "Choose a priority", done: "Done", cancel: "Cancel",
    low: "Low", normal: "Normal", high: "High", urgent: "Urgent",
    example: "Example",
    exampleHint: "The priority of a task, picked from a native list.",
    variants: "Variants",
    variantsHint: "The default field, as above, or a compact trigger.", compact: "Compact trigger",
    sizes: "Sizes",
    sm: "Small", md: "Medium", lg: "Large",
    states: "States",
    statesHint: "Disabled, keeping its value. Urgent is a disabled option.",
    disabled: "Disabled field",
    controlled: "Controlled",
    selected: "Current priority: {value}",
    controller: "Controller",
    controllerLabel: "Priority picker", open: "Open picker", reset: "Clear selection",
  },
});

const sizes: readonly SelectSize[] = ["sm", "md", "lg"];

export default function SelectDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [selected, setSelected] = useState<string | null>("normal");
  const [api] = useState(selectPrimitive.createApi);
  const items = useMemo(() => [
    { key: "low", label: t.low },
    { key: "normal", label: t.normal },
    { key: "high", label: t.high },
    { key: "urgent", label: t.urgent, disabled: true },
  ], [t]);
  const field = { placeholder: t.placeholder, doneLabel: t.done, cancelLabel: t.cancel, items };
  const display = items.find(({ key }) => key === selected)?.label ?? t.placeholder;
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <Select.Root {...field} label={t.priority} hint={t.priorityHint} defaultValue="normal" />
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsHint}>
        <Select.Root {...field} label={t.compact} variant="compact" />
      </DemoSection>
      <DemoSection title={t.sizes}>
        {sizes.map((size) => <Select.Root key={size} {...field} label={t[size]} size={size} />)}
      </DemoSection>
      <DemoSection title={t.states} description={t.statesHint}>
        <Select.Root {...field} label={t.disabled} defaultValue="normal" disabled />
      </DemoSection>
      <DemoSection title={t.controlled}>
        <Select.Root {...field} label={t.priority} value={selected} onValueChange={setSelected} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.selected, { value: display })}</Text>
        <Button.Root label={t.reset} variant="secondary" onPress={() => setSelected(null)} />
      </DemoSection>
      <DemoSection title={t.controller}>
        <Select.Root {...field} label={t.controllerLabel} api={api} />
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
