import { Text, View } from "nitro-ui-renderer";
import { ScrollShadow, type ScrollShadowStyles, type ScrollShadowVisibility } from "nitro-blocks/scroll-shadow";
import { Surface } from "nitro-blocks/surface";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A route's delivery stops: an edge fades only while content waits behind it. The fade runs natively.",
    stop: "Stop {index}",
    stopDetail: "Pickup window {start}:00 to {end}:00",
    horizontal: "Horizontal",
    horizontalNote: "The leading edge fades in once the row scrolls.",
    tag: "Tag {index}",
    visibility: "Visibility",
    visibilityNote: "auto follows the scroll position; always and never fix both edges.",
    auto: "auto",
    always: "always",
    never: "never",
    sizes: "Sizes",
    sizesNote: "Fade size: the fade length in points.",
    sizeValue: "size {size}",
    states: "States",
    statesNote: "Content that fits: nothing is hidden, so nothing fades.",
    short: "Two short lines fit without scrolling.",
  },
});

const stops = Array.from({ length: 14 }, (_, index) => index + 1);
const tags = Array.from({ length: 12 }, (_, index) => index + 1);
const visibilities: readonly ScrollShadowVisibility[] = ["auto", "always", "never"];
const fadeSize = 48;
const tagRow: ScrollShadowStyles = {
  content: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm, paddingVertical: tokens.spacing.xxs } }),
};

function Stops({ count = stops.length }: { count?: number }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  return (
    <View layout={{ gap: tokens.spacing.md, padding: tokens.spacing.lg }}>
      {stops.slice(0, count).map((index) => (
        <View key={index} layout={{ gap: tokens.spacing.xxs }}>
          <Text {...textStyle(tokens, "body")}>{format(t.stop, { index })}</Text>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(t.stopDetail, { start: 7 + (index % 8), end: 9 + (index % 8) })}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function ScrollShadowDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const chip = {
    height: 36,
    paddingHorizontal: tokens.spacing.lg,
    justifyContent: "center",
  } as const;
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Surface padding="none">
          <ScrollShadow layout={{ height: 260 }}>
            <Stops />
          </ScrollShadow>
        </Surface>
      </DemoSection>
      <DemoSection title={t.sizes} description={t.sizesNote}>
        <Text {...note}>{format(t.sizeValue, { size: fadeSize })}</Text>
        <Surface padding="none">
          <ScrollShadow size={fadeSize} layout={{ height: 180 }}>
            <Stops />
          </ScrollShadow>
        </Surface>
      </DemoSection>
      <DemoSection title={t.horizontal} description={t.horizontalNote}>
        <ScrollShadow orientation="horizontal" showsIndicator={false} styles={tagRow}>
          {tags.map((index) => (
            <View key={index} layout={chip} style={{ background: tokens.colors.accentSoft, cornerRadius: 18 }}>
              <Text {...textStyle(tokens, "subheadline", tokens.colors.accentSoftForeground)}>
                {format(t.tag, { index })}
              </Text>
            </View>
          ))}
        </ScrollShadow>
      </DemoSection>
      <DemoSection title={t.visibility} description={t.visibilityNote}>
        {visibilities.map((visibility) => (
          <View key={visibility} layout={{ gap: tokens.spacing.xs }}>
            <Text {...note}>{t[visibility]}</Text>
            <Surface padding="none">
              <ScrollShadow visibility={visibility} layout={{ height: 140 }}>
                <Stops count={6} />
              </ScrollShadow>
            </Surface>
          </View>
        ))}
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote}>
        <Surface padding="none">
          <ScrollShadow layout={{ height: 80 }}>
            <Text {...textStyle(tokens, "body")} layout={{ padding: tokens.spacing.lg }}>
              {t.short}
            </Text>
          </ScrollShadow>
        </Surface>
      </DemoSection>
    </DemoPage>
  );
}
