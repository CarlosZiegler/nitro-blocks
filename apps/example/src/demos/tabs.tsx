import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Tabs, tabsPrimitive, type TabsSize, type TabsVariant } from "nitro-blocks/tabs";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A delivery route: its overview, recent activity and settings, one panel at a time.",
    variants: "Variants",
    variantsNote: "Pill for a segmented look, underline for content sections.",
    overview: "Overview",
    activity: "Activity",
    settings: "Settings",
    overviewBody: "Twelve deliveries this week, two waiting for a signature.",
    activityBody: "The last event was a pickup at the north depot.",
    settingsBody: "Notifications and sharing for this route.",
    pill: "Pill",
    underline: "Underline",
    glass: "Liquid Glass",
    glassNote: "A segmented pill floating on Liquid Glass. Turn Glass off for the opaque fallback.",
    scrollable: "Scrollable",
    scrollableNote: "Tabs keep their natural width and the strip scrolls sideways.",
    inbox: "Inbox",
    drafts: "Drafts",
    sent: "Sent",
    archive: "Archive",
    spam: "Spam",
    trash: "Trash",
    flagged: "Flagged",
    later: "Later",
    sizes: "Sizes",
    states: "States",
    statesNote: "A disabled tab is skipped; a disabled group ignores every input.",
    controlled: "Controlled",
    controlledNote: "The selection lives in this screen's state.",
    selected: "Selected: {value}",
    keepState: "Panels stay mounted: this count survives switching tabs.",
    count: "Tapped {count} times",
    tap: "Tap",
    controller: "Controller",
    controllerNote: "The api selects through the same path as touch and the agent.",
    previous: "Previous",
    next: "Next",
    status: "Last result: {status}",
    none: "none",
  },
});

const variants: readonly TabsVariant[] = ["pill", "underline"];
const sizes: readonly TabsSize[] = ["sm", "md", "lg"];
const folders = ["inbox", "drafts", "sent", "archive", "spam", "trash", "flagged", "later"] as const;

export default function TabsDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [value, setValue] = useState("overview");
  const [status, setStatus] = useState<string>(t.none);
  const [api] = useState(() => tabsPrimitive.createApi());
  const items = [
    { key: "overview", label: t.overview },
    { key: "activity", label: t.activity },
    { key: "settings", label: t.settings },
  ];
  const bodies: Record<string, string> = {
    overview: t.overviewBody,
    activity: t.activityBody,
    settings: t.settingsBody,
  };
  const body = textStyle(tokens, "body", tokens.colors.foreground);
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const panels = items.map((item) => (
    <Tabs.Panel key={item.key} tab={item.key}>
      <Text {...body}>{bodies[item.key]}</Text>
    </Tabs.Panel>
  ));
  const many = folders.map((key) => ({ key, label: t[key] }));
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Tabs.Root items={items} variant="pill" layout={{ gap: tokens.spacing.md }}>
          <Tabs.List />
          {panels}
        </Tabs.Root>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        {variants.map((variant) => (
          <View key={variant} layout={{ gap: tokens.spacing.sm }}>
            <Text {...note}>{t[variant]}</Text>
            <Tabs.Root items={items} variant={variant} layout={{ gap: tokens.spacing.md }}>
              <Tabs.List />
              {panels}
            </Tabs.Root>
          </View>
        ))}
      </DemoSection>
      <DemoSection title={t.sizes}>
        {sizes.map((size) => (
          <Tabs.Root key={size} items={items} size={size} />
        ))}
      </DemoSection>
      <DemoSection title={t.scrollable} description={t.scrollableNote}>
        <Tabs.Root items={many} variant="underline" scrollable />
        <Tabs.Root items={many} variant="pill" scrollable />
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote}>
        <Tabs.Root items={[items[0]!, { ...items[1]!, disabled: true }, items[2]!]} />
        <Tabs.Root items={items} variant="underline" disabled />
      </DemoSection>
      <DemoSection title={t.glass} description={t.glassNote} backdrop>
        <Tabs.Root items={items} variant="glass" />
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledNote}>
        <Tabs.Root items={items} value={value} onValueChange={setValue} layout={{ gap: tokens.spacing.md }}>
          <Tabs.List />
          <Tabs.Panel tab="overview">
            <Text {...note}>{t.keepState}</Text>
            <PanelCounter label={t.tap} template={t.count} />
          </Tabs.Panel>
          <Tabs.Panel tab="activity">
            <Text {...body}>{t.activityBody}</Text>
          </Tabs.Panel>
          <Tabs.Panel tab="settings">
            <Text {...body}>{t.settingsBody}</Text>
          </Tabs.Panel>
        </Tabs.Root>
        <Text {...note}>{format(t.selected, { value: items.find((item) => item.key === value)?.label ?? t.none })}</Text>
      </DemoSection>
      <DemoSection title={t.controller} description={t.controllerNote}>
        <Tabs.Root items={items} api={api} />
        <DemoRow>
          <Button.Root label={t.previous} onPress={() => setStatus(api.current?.previous() ?? t.none)} />
          <Button.Root label={t.next} onPress={() => setStatus(api.current?.next() ?? t.none)} />
        </DemoRow>
        <Text {...note}>{format(t.status, { status })}</Text>
      </DemoSection>
    </DemoPage>
  );
}

/** Local state inside a panel, to show that switching tabs keeps it. */
function PanelCounter({ label, template }: { label: string; template: string }) {
  const { tokens } = useTheme();
  const [count, setCount] = useState(0);
  return (
    <DemoRow>
      <Button.Root label={label} onPress={() => setCount((current) => current + 1)} />
      <Text {...textStyle(tokens, "body", tokens.colors.foreground)}>{format(template, { count })}</Text>
    </DemoRow>
  );
}
