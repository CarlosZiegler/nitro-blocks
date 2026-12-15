import { Text } from "nitro-ui-renderer";
import { Surface, type SurfaceVariant } from "nitro-blocks/surface";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A boarding pass summary grouped on the default surface.",
    flight: "Lisbon to Berlin",
    flightDetail: "TP 534 departs 09:40 from Terminal 1. Seat 14A.",
    variants: "Variants",
    variantsNote: "Three elevations of the surface tokens on the screen background.",
    default: "Default",
    secondary: "Secondary",
    tertiary: "Tertiary",
    defaultBody: "The base container for grouped content.",
    secondaryBody: "A step up, for nested or highlighted areas.",
    tertiaryBody: "The strongest fill, for wells inside other surfaces.",
    shadow: "Shadow",
    shadowNote: "The surface shadow shows in light mode only; dark mode separates by fill.",
    withShadow: "With shadow",
    composition: "Composition",
    compositionNote: "Nested surfaces: secondary inside default, tertiary inside secondary.",
    sizes: "Sizes",
    sizesNote: "Radius and padding come from the theme tokens for corner radius and inner padding.",
    small: "radius sm, padding md",
    card: "radius card, padding lg",
    sheet: "radius sheet, padding xl",
  },
});

const variants: readonly SurfaceVariant[] = ["default", "secondary", "tertiary"];

export default function SurfaceDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const title = textStyle(tokens, "headline");
  const body = textStyle(tokens, "subheadline", tokens.colors.muted);
  const bodies: Record<SurfaceVariant, string> = {
    default: t.defaultBody,
    secondary: t.secondaryBody,
    tertiary: t.tertiaryBody,
  };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Surface layout={{ gap: tokens.spacing.xs }}>
          <Text {...title}>{t.flight}</Text>
          <Text {...body}>{t.flightDetail}</Text>
        </Surface>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        {variants.map((variant) => (
          <Surface key={variant} variant={variant} layout={{ gap: tokens.spacing.xs }}>
            <Text {...title}>{t[variant]}</Text>
            <Text {...body}>{bodies[variant]}</Text>
          </Surface>
        ))}
      </DemoSection>
      <DemoSection title={t.sizes} description={t.sizesNote}>
        <Surface variant="secondary" radius="sm" padding="md">
          <Text {...body}>{t.small}</Text>
        </Surface>
        <Surface variant="secondary" radius="card" padding="lg">
          <Text {...body}>{t.card}</Text>
        </Surface>
        <Surface variant="secondary" radius="sheet" padding="xl">
          <Text {...body}>{t.sheet}</Text>
        </Surface>
      </DemoSection>
      <DemoSection title={t.composition} description={t.compositionNote}>
        <Surface layout={{ gap: tokens.spacing.md }}>
          <Text {...title}>{t.default}</Text>
          <Surface variant="secondary" radius="lg" padding="md" layout={{ gap: tokens.spacing.md }}>
            <Text {...title}>{t.secondary}</Text>
            <Surface variant="tertiary" radius="md" padding="md">
              <Text {...body}>{t.tertiary}</Text>
            </Surface>
          </Surface>
        </Surface>
      </DemoSection>
      <DemoSection title={t.shadow} description={t.shadowNote}>
        <Surface shadow layout={{ gap: tokens.spacing.xs }}>
          <Text {...title}>{t.withShadow}</Text>
          <Text {...body}>{t.defaultBody}</Text>
        </Surface>
      </DemoSection>
    </DemoPage>
  );
}
