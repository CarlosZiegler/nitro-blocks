import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Card, cardPrimitive, type CardSize, type CardVariant } from "nitro-blocks/card";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A delivery route: the pressable card is one button, scales natively while pressed and opens the itinerary.",
    variants: "Variants",
    variantsNote: "Default, secondary, tertiary and outline. The default card casts the surface shadow in light mode.",
    title: "Weekly summary",
    description: "Twelve deliveries completed.",
    body: "Next pickup tomorrow at 9:00 from the north depot.",
    footer: "Updated just now",
    default: "Default",
    secondary: "Secondary",
    tertiary: "Tertiary",
    outline: "Outline",
    glass: "Glass",
    sizes: "Sizes",
    small: "Small",
    medium: "Medium",
    large: "Large",
    sizeBody: "Padding and type grow with the size.",
    openRoute: "Open route",
    closeRoute: "Close route",
    itinerary: "North depot → Market Square → Riverside. Next pickup at 09:00.",
    routeTitle: "Route 14",
    routeDescription: "Six stops, 22 km",
    disabledTitle: "Archived route",
    disabledDescription: "Read-only until restored",
    pressCount: "Opened {count} times",
    composition: "Composition",
    compositionNote: "Header, body and a footer with actions: a static card keeps its child controls.",
    preview: "Preview",
    share: "Share",
    states: "States",
    statesNote: "A disabled pressable card dims and ignores presses until restored.",
    glassSection: "Liquid Glass",
    glassNote: "Glass belongs over media. Turn Glass off to see the opaque fallback.",
    nowPlaying: "Now playing",
    track: "Morning Commute, Episode 12",
    controller: "Controller",
    controllerNote: "The api presses the card through the same path as touch and the agent.",
    pressFromApi: "Press from api",
    lastSource: "Last press: {source}",
    none: "none",
  },
});

const primaryVariants = ["default", "secondary"] as const;
const additionalVariants = ["tertiary", "outline"] as const;
const sizes: readonly CardSize[] = ["sm", "md", "lg"];

export default function CardDemo() {
  const t = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [count, setCount] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [source, setSource] = useState<string>(t.none);
  const [api] = useState(() => cardPrimitive.createApi());
  const variantNames: Record<CardVariant, string> = {
    default: t.default,
    secondary: t.secondary,
    tertiary: t.tertiary,
    outline: t.outline,
    glass: t.glass,
  };
  const sizeNames: Record<CardSize, string> = { sm: t.small, md: t.medium, lg: t.large };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Card.Root
          variant="default"
          label={expanded ? t.closeRoute : t.openRoute}
          onPress={() => {
            if (!expanded) setCount((value) => value + 1);
            setExpanded(!expanded);
          }}
        >
          <Card.Header>
            <Card.Title>{t.routeTitle}</Card.Title>
            <Card.Description>{t.routeDescription}</Card.Description>
          </Card.Header>
          {expanded && <Card.Body>{t.itinerary}</Card.Body>}
        </Card.Root>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.pressCount, { count })}</Text>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        {primaryVariants.map((variant) => (
          <Card.Root key={variant} variant={variant}>
            <Card.Header>
              <Card.Title>{`${variantNames[variant]} · ${t.title}`}</Card.Title>
              <Card.Description>{t.description}</Card.Description>
            </Card.Header>
            {variant === "default" ? <Card.Body>{t.body}</Card.Body> : null}
          </Card.Root>
        ))}
        {additionalVariants.map((variant) => (
          <Card.Root key={variant} variant={variant} title={variantNames[variant]} description={t.description} />
        ))}
      </DemoSection>
      <DemoSection title={t.sizes}>
        {sizes.map((size) => (
          <Card.Root key={size} size={size} variant="secondary" title={sizeNames[size]} description={t.sizeBody} />
        ))}
      </DemoSection>
      <DemoSection title={t.composition} description={t.compositionNote}>
        <Card.Root variant="outline">
          <Card.Header>
            <Card.Title>{t.title}</Card.Title>
            <Card.Description>{t.description}</Card.Description>
          </Card.Header>
          <Card.Footer>
            <Button.Root label={t.preview} onPress={echo(t.preview)} />
            <Button.Root label={t.share} onPress={echo(t.share)} />
            <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{t.footer}</Text>
          </Card.Footer>
        </Card.Root>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote}>
        <Card.Root
          variant="secondary"
          label={t.disabledTitle}
          title={t.disabledTitle}
          description={t.disabledDescription}
          disabled
          onPress={echo(t.disabledTitle)}
        />
      </DemoSection>
      <DemoSection title={t.glassSection} description={t.glassNote} backdrop>
        <Card.Root variant="glass" title={t.nowPlaying} description={t.track} />
      </DemoSection>
      <DemoSection title={t.controller} description={t.controllerNote}>
        <Card.Root
          variant="default"
          label={t.openRoute}
          title={t.routeTitle}
          description={t.routeDescription}
          api={api}
          onPress={(details) => setSource(details.source)}
        />
        <DemoRow>
          <Button.Root label={t.pressFromApi} onPress={() => {
            api.current?.press();
          }} />
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.lastSource, { source })}</Text>
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
