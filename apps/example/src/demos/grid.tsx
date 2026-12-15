import { useMemo, useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Grid, gridPrimitive, type GridVisibleRange } from "nitro-blocks/grid";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    note: "A palette of {count} recycled color swatches. Pull down to add more. Columns follow the width; rotate to keep the first visible swatch in view.",
    controller: "Controller",
    controllerNote: "The api scrolls to a swatch by its key.",
    visible: "Visible: {first}–{last} ({reason})",
    nothing: "Visible: none yet",
    jump: "Jump to swatch {number}",
    top: "Back to the top",
    swatch: "Swatch {number}",
    grid: "Swatches",
    refreshed: "Added {count} swatches",
  },
});

type Swatch = { key: string; number: number; hue: number };

const makeSwatches = (from: number, count: number): Swatch[] =>
  Array.from({ length: count }, (_, offset) => {
    const number = from + offset;
    return { key: `swatch-${number}`, number, hue: (number * 37) % 360 };
  });

/** HSL to a hex string, so each swatch gets a stable color without a palette file. */
function hsl(hue: number, saturation: number, lightness: number) {
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export default function GridDemo() {
  const t = useStrings(strings);
  const { tokens, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [swatches, setSwatches] = useState(() => makeSwatches(1, 300));
  const [range, setRange] = useState<{ range: GridVisibleRange; reason: string }>();
  const [refreshing, setRefreshing] = useState(false);
  const [api] = useState(() => gridPrimitive.createApi());
  const lightness = scheme === "dark" ? 0.42 : 0.62;

  const refreshControl = useMemo(
    () => ({
      refreshing,
      tintColor: tokens.colors.accent,
      onRefresh: () => {
        setRefreshing(true);
        // A stand-in for a network request.
        setTimeout(() => {
          setSwatches((current) => [...makeSwatches(current.length + 1, 12), ...current]);
          setRefreshing(false);
        }, 900);
      },
    }),
    [refreshing, tokens.colors.accent],
  );

  const header = (
    <View layout={{ gap: tokens.spacing.xxxl, paddingBottom: tokens.spacing.lg }}>
      <DemoIntro />
      <DemoSection title={t.example} description={format(t.note, { count: swatches.length })}>
        <Text {...textStyle(tokens, "footnote")}>
          {range
            ? format(t.visible, { first: range.range.first + 1, last: range.range.last + 1, reason: range.reason })
            : t.nothing}
        </Text>
      </DemoSection>
    </View>
  );
  const footer = (
    <View layout={{ paddingTop: tokens.spacing.xxxl }}>
      <DemoSection title={t.controller} description={t.controllerNote}>
        <DemoRow>
          <Button.Root
            label={format(t.jump, { number: 150 })}
            variant="secondary"
            size="sm"
            onPress={() => {
              api.current?.scrollToKey("swatch-150");
            }}
          />
          <Button.Root
            label={t.top}
            variant="tertiary"
            size="sm"
            onPress={() => {
              const first = swatches[0];
              if (first) api.current?.scrollToKey(first.key);
            }}
          />
        </DemoRow>
      </DemoSection>
    </View>
  );

  return (
    <Grid.Root
      items={swatches}
      label={t.grid}
      api={api}
      minItemWidth={72}
      itemHeight={72}
      spacing={tokens.spacing.xs}
      header={header}
      footer={footer}
      refreshControl={refreshControl}
      contentPadding={{
        top: insets.top + tokens.spacing.lg,
        left: tokens.spacing.gutter,
        right: tokens.spacing.gutter,
        bottom: insets.bottom + CONTROL_BAR_CLEARANCE,
      }}
      onVisibleRangeChange={(next, { reason }) => setRange({ range: next, reason })}
      renderItem={(swatch) => (
        <Grid.Item
          label={format(t.swatch, { number: swatch.number })}
          style={{ background: hsl(swatch.hue, 0.55, lightness), cornerRadius: tokens.radius.sm }}
          layout={{ alignItems: "center", justifyContent: "center" }}
        >
          <Text {...textStyle(tokens, "caption1", tokens.colors.accentForeground)} fontWeight="semibold">
            {String(swatch.number)}
          </Text>
        </Grid.Item>
      )}
    />
  );
}
