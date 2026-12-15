import { memo, useCallback } from "react";
import type { StackNavigationProp } from "nitro-ui-navigation";
import { ScrollView, ScrollViewContent, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { categories, type CatalogCategory, type CatalogEntry } from "nitro-blocks/catalog";
import { ListRow, ListSection, type ListRowIconTint } from "nitro-blocks/list-row";
import { Icon } from "nitro-blocks/icon";
import { Semantics } from "nitro-blocks/semantics";
import { textStyle, useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { updatesDemoEntry } from "../demos/updates";
import { foldablesDemoEntry } from "../demos/foldables";
import { isDemoVisible, visibleCatalog } from "../demos/registry";
import { defineStrings, format, useStrings } from "../i18n";
import { symbolFallback } from "../shell/symbols";

const strings = defineStrings({
  en: {
    title: "Nitro Blocks",
    notice: "Work in progress",
    noticeBody: "The library and example app are still under construction.",
    showcase: "Showcase",
    fernway: "Fernway",
    fernwayDetail: "Explore a personal banking app built with the kit.",
    benchmarks: "Chart benchmarks",
    benchmarksDetail: "Measure scrubbing, live data, morphs and large data sets.",
    subtitle: "{count} native-first components for NitroUI. Tap one to try every variant.",
  },
});

/** One SF Symbol tile per category, like the rows in Settings. */
const categoryIcons: Record<CatalogCategory, { symbol: string; tint: ListRowIconTint }> = {
  actions: { symbol: "hand.tap.fill", tint: "accent" },
  forms: { symbol: "pencil", tint: "warning" },
  selection: { symbol: "checkmark.circle.fill", tint: "success" },
  collections: { symbol: "square.stack.fill", tint: "accent" },
  overlays: { symbol: "rectangle.on.rectangle", tint: "default" },
  feedback: { symbol: "bell.fill", tint: "danger" },
  charts: { symbol: "chart.xyaxis.line", tint: "success" },
  layout: { symbol: "square.grid.2x2.fill", tint: "accent" },
  media: { symbol: "textformat", tint: "warning" },
  effects: { symbol: "sparkles", tint: "accent" },
};

const grouped = categories
  .map((category) => ({
    ...category,
    entries: visibleCatalog.filter((entry) => entry.category === category.id),
  }))
  .filter(({ entries }) => entries.length > 0);

const extraDemos = [
  { ...updatesDemoEntry, icon: "arrow.down.circle.fill" },
  { ...foldablesDemoEntry, icon: "rectangle.split.2x1" },
].filter(({ slug }) => isDemoVisible(slug));

export function CatalogScreen({
  navigation,
  openShowcase,
}: {
  navigation: Pick<StackNavigationProp<CatalogRoutes>, "navigate">;
  openShowcase(): void;
}) {
  const t = useStrings(strings);
  // One stable callback keeps the memoized rows from re-rendering when the stack re-renders.
  const open = useCallback((slug: string) => navigation.navigate("Component", { slug }), [navigation]);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View layout={{ flex: 1, paddingTop: insets.top }} style={{ background: tokens.colors.background }}>
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
      >
        <ScrollViewContent
          layout={{
            paddingTop: tokens.spacing.xl,
            paddingHorizontal: tokens.spacing.gutter,
            paddingBottom: insets.bottom + tokens.spacing.xxxl,
            gap: tokens.spacing.xxl,
          }}
        >
          <View layout={{ gap: tokens.spacing.xs }}>
            <Semantics role="text" heading label={t.title}>
              <Text {...textStyle(tokens, "largeTitle")}>{t.title}</Text>
            </Semantics>
            <Text {...textStyle(tokens, "subheadline", tokens.colors.muted)}>
              {format(t.subtitle, { count: visibleCatalog.length })}
            </Text>
          </View>
          <View layout={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Icon symbol="hammer" size={16} color={tokens.colors.muted} />
            <View layout={{ flex: 1 }}>
              <Text {...textStyle(tokens, "footnote")} fontWeight="semibold">
                {t.notice}
              </Text>
              <Text {...textStyle(tokens, "caption1", tokens.colors.muted)}>{t.noticeBody}</Text>
            </View>
          </View>
          <ListSection.Root header={t.showcase}>
            <ListRow.Root
              itemKey="showcase"
              label={t.fernway}
              description={t.fernwayDetail}
              icon="wallet.bifold.fill"
              iconFallback={symbolFallback("wallet.bifold.fill")}
              iconTint="accent"
              accessory="chevron"
              onPress={openShowcase}
            />
            <ListRow.Root
              itemKey="chart-bench"
              label={t.benchmarks}
              description={t.benchmarksDetail}
              icon="speedometer"
              iconFallback={symbolFallback("speedometer")}
              iconTint="accent"
              accessory="chevron"
              onPress={() => navigation.navigate("ChartBench")}
            />
          </ListSection.Root>
          {extraDemos.length > 0 && (
            <ListSection.Root>
              {extraDemos.map(({ slug, title, description, icon }) => (
                <ListRow.Root
                  key={slug}
                  itemKey={slug}
                  label={title}
                  description={description}
                  icon={icon}
                  iconFallback={symbolFallback(icon)}
                  iconTint="accent"
                  accessory="chevron"
                  onPress={() => open(slug)}
                />
              ))}
            </ListSection.Root>
          )}
          {grouped.map((group) => (
            <ListSection.Root key={group.id} header={group.title}>
              {group.entries.map((entry) => (
                <CatalogRow key={entry.slug} entry={entry} open={open} />
              ))}
            </ListSection.Root>
          ))}
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}

const CatalogRow = memo(function CatalogRow({
  entry,
  open,
}: {
  entry: CatalogEntry;
  open(slug: string): void;
}) {
  const icon = categoryIcons[entry.category];
  return (
    <ListRow.Root
      itemKey={entry.slug}
      label={entry.name}
      hint={entry.summary}
      icon={icon.symbol}
      iconFallback={symbolFallback(icon.symbol)}
      iconTint={icon.tint}
      accessory="chevron"
      onPress={() => open(entry.slug)}
    />
  );
});
