import { Text, View } from "nitro-ui-renderer";
import { Separator } from "nitro-blocks/separator";
import { Surface } from "nitro-blocks/surface";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A mailbox list: a one-pixel hairline in the separator color, inset like UIKit's.",
    inbox: "Inbox",
    drafts: "Drafts",
    sent: "Sent",
    vertical: "Vertical",
    verticalNote: "Stretches to its row's height.",
    day: "Day",
    week: "Week",
    month: "Month",
    insets: "Insets",
    insetsNote: "Leading inset lines up with text; both ends for a centered rule.",
    leading: "Inset start 16",
    both: "Inset 32 on both ends",
    none: "Full width",
    variants: "Variants",
    variantsNote: "thin is one device pixel, thick one point.",
    thin: "thin",
    thick: "thick",
  },
});

export default function SeparatorDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const body = textStyle(tokens, "body");
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const row = { paddingVertical: tokens.spacing.md, paddingHorizontal: tokens.spacing.lg } as const;
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Surface padding="none">
          <Text {...body} layout={row}>{t.inbox}</Text>
          <Separator inset={{ start: tokens.spacing.lg }} />
          <Text {...body} layout={row}>{t.drafts}</Text>
          <Separator inset={{ start: tokens.spacing.lg }} />
          <Text {...body} layout={row}>{t.sent}</Text>
        </Surface>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        <View layout={{ gap: tokens.spacing.md }}>
          <Text {...note}>{t.thin}</Text>
          <Separator variant="thin" />
          <Text {...note}>{t.thick}</Text>
          <Separator variant="thick" />
        </View>
      </DemoSection>
      <DemoSection title={t.vertical} description={t.verticalNote}>
        <Surface padding="md" layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-around" }}>
          <Text {...body}>{t.day}</Text>
          <Separator orientation="vertical" layout={{ height: 24 }} />
          <Text {...body}>{t.week}</Text>
          <Separator orientation="vertical" layout={{ height: 24 }} />
          <Text {...body}>{t.month}</Text>
        </Surface>
      </DemoSection>
      <DemoSection title={t.insets} description={t.insetsNote}>
        <View layout={{ gap: tokens.spacing.md }}>
          <Text {...note}>{t.none}</Text>
          <Separator />
          <Text {...note}>{t.leading}</Text>
          <Separator inset={{ start: 16 }} />
          <Text {...note}>{t.both}</Text>
          <Separator inset={32} />
        </View>
      </DemoSection>
    </DemoPage>
  );
}
