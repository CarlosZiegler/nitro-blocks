import { View } from "nitro-ui-renderer";
import { Text, type TextColor } from "nitro-blocks/text";
import { useTheme, type TextVariant } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A route summary: a heading, body copy and a muted footnote.",
    exampleTitle: "North district deliveries",
    exampleFootnote: "Updated 5 minutes ago",
    variants: "Variants",
    variantsNote: "The type scale: every step of the iOS text styles.",
    colors: "Colors",
    colorsNote: "Semantic color tokens that follow light and dark mode.",
    foreground: "Foreground for primary text",
    muted: "Muted for secondary text",
    accent: "Accent for emphasis",
    success: "Success for a completed state",
    warning: "Warning for attention",
    danger: "Danger for errors",
    weights: "Weights",
    regular: "Regular",
    medium: "Medium",
    semibold: "Semibold",
    bold: "Bold",
    alignment: "Alignment",
    start: "Aligned to the start",
    center: "Centered",
    end: "Aligned to the end",
    truncation: "Line limit",
    truncationNote: "numberOfLines truncates with an ellipsis.",
    long: "Deliveries for the north district are grouped by street, then by time window, so the driver can plan the whole route before leaving the depot.",
    accessibility: "Accessibility & i18n",
    accessibilityNote: "Headings: heading marks the text so VoiceOver can jump between sections.",
    headingText: "Route details",
    largeTitle: "Large Title",
    title1: "Title 1",
    title2: "Title 2",
    title3: "Title 3",
    headline: "Headline",
    body: "Body",
    callout: "Callout",
    subheadline: "Subheadline",
    footnote: "Footnote",
    caption1: "Caption 1",
    caption2: "Caption 2",
  },
});

const scale: readonly TextVariant[] = [
  "largeTitle",
  "title1",
  "title2",
  "title3",
  "headline",
  "body",
  "callout",
  "subheadline",
  "footnote",
  "caption1",
  "caption2",
];
const colors = ["foreground", "muted", "accent", "success", "warning", "danger"] as const satisfies readonly TextColor[];

export default function TextDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const column = { gap: tokens.spacing.sm } as const;
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <View layout={column}>
          <Text variant="title3" heading>
            {t.exampleTitle}
          </Text>
          <Text>{t.long}</Text>
          <Text variant="footnote" color="muted">
            {t.exampleFootnote}
          </Text>
        </View>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        <View layout={column}>
          {scale.map((variant) => (
            <Text key={variant} variant={variant} numberOfLines={1}>
              {t[variant]}
            </Text>
          ))}
        </View>
      </DemoSection>
      <DemoSection title={t.colors} description={t.colorsNote}>
        <View layout={column}>
          {colors.map((color) => (
            <Text key={color} color={color}>
              {t[color]}
            </Text>
          ))}
        </View>
      </DemoSection>
      <DemoSection title={t.weights}>
        <View layout={column}>
          {(["regular", "medium", "semibold", "bold"] as const).map((weight) => (
            <Text key={weight} weight={weight}>
              {t[weight]}
            </Text>
          ))}
        </View>
      </DemoSection>
      <DemoSection title={t.alignment}>
        <View layout={column}>
          <Text align="start">{t.start}</Text>
          <Text align="center">{t.center}</Text>
          <Text align="end">{t.end}</Text>
        </View>
      </DemoSection>
      <DemoSection title={t.truncation} description={t.truncationNote}>
        <View layout={column}>
          <Text numberOfLines={1}>{t.long}</Text>
          <Text numberOfLines={2} color="muted">
            {t.long}
          </Text>
        </View>
      </DemoSection>
      <DemoSection title={t.accessibility} description={t.accessibilityNote}>
        <Text variant="title2" heading>
          {t.headingText}
        </Text>
      </DemoSection>
    </DemoPage>
  );
}
