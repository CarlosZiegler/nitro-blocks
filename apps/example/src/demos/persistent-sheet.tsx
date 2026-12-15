import { useLayoutEffect, useMemo, useState } from "react";
import { Platform } from "nitro-ui-core";
import { useNavigation, type StackNavigationProp } from "nitro-ui-navigation";
import {
  ListDataSource,
  List,
  Text,
  View,
  useSafeAreaInsets,
  type ListItem,
  type ListRenderers,
} from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { useStableCallback } from "nitro-blocks/core";
import { IconButton } from "nitro-blocks/icon-button";
import { hasIcon, Icon } from "nitro-blocks/icon";
import { ListRow, type ListRowIconTint } from "nitro-blocks/list-row";
import { PersistentSheet, persistentSheetPrimitive } from "nitro-blocks/persistent-sheet";
import { PressSurface } from "nitro-blocks/pressable-feedback";
import { SearchField } from "nitro-blocks/search-field";
import { announce, Semantics } from "nitro-blocks/semantics";
import { textStyle, useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    components: "Back to components",
    example: "Example",
    exampleDescription: "Search for a place while keeping the map in view.",
    sheet: "Places", handle: "Sheet grabber", expand: "Expand sheet", collapse: "Collapse sheet",
    peek: "Collapsed", half: "Half height", full: "Full height",
    title: "Places nearby", summary: "{count} places · {detent}", selected: "{place} selected",
    singleResult: "1 place · {detent}",
    search: "Search places", clear: "Clear search", locate: "Show my location", located: "Showing your location",
    empty: "No matching places",
    you: "Your location", pin: "{place}, map pin",
  },
});

type Place = { key: string; name: string; kind: string; distance: string; icon: string; tint: ListRowIconTint; x?: `${number}%`; y?: `${number}%` };

const places: readonly Place[] = [
  { key: "cafe", name: "Riverside Café", kind: "Coffee", distance: "120 m", icon: "cup.and.saucer.fill", tint: "warning", x: "22%", y: "18%" },
  { key: "books", name: "Harbor Books", kind: "Bookshop", distance: "300 m", icon: "book.fill", tint: "accent", x: "64%", y: "12%" },
  { key: "park", name: "Linden Park", kind: "Park", distance: "450 m", icon: "leaf.fill", tint: "success", x: "40%", y: "34%" },
  { key: "market", name: "Night Market", kind: "Market", distance: "600 m", icon: "cart.fill", tint: "danger", x: "76%", y: "40%" },
  { key: "museum", name: "Glass Museum", kind: "Museum", distance: "800 m", icon: "building.columns.fill", tint: "default", x: "14%", y: "46%" },
  { key: "bikes", name: "Station Bikes", kind: "Bike rental", distance: "1 km", icon: "bicycle", tint: "success", x: "56%", y: "56%" },
  { key: "deli", name: "Fern Street Deli", kind: "Restaurant", distance: "1.2 km", icon: "fork.knife", tint: "warning" },
  { key: "gallery", name: "Canal Gallery", kind: "Gallery", distance: "1.4 km", icon: "paintpalette.fill", tint: "accent" },
  { key: "pharmacy", name: "Corner Pharmacy", kind: "Pharmacy", distance: "1.5 km", icon: "cross.case.fill", tint: "danger" },
  { key: "view", name: "Hilltop Viewpoint", kind: "Viewpoint", distance: "2 km", icon: "binoculars.fill", tint: "default" },
  { key: "pool", name: "Lakeside Pool", kind: "Swimming", distance: "2.3 km", icon: "figure.pool.swim", tint: "accent" },
  { key: "bakery", name: "Old Town Bakery", kind: "Bakery", distance: "2.6 km", icon: "birthday.cake.fill", tint: "warning" },
];

type Rows = { place: Place };

/**
 * A places screen: a stand-in map stays usable behind the sheet at peek and half height, the
 * locate button rides up with the sheet, and the tab bar below stays in place.
 */
export default function PersistentSheetDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const navigation = useNavigation<StackNavigationProp<CatalogRoutes>>();
  const [index, setIndex] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [api] = useState(persistentSheetPrimitive.createApi);
  const insets = useSafeAreaInsets();
  const detents = [t.peek, t.half, t.full];
  const select = useStableCallback((key: string) => {
    setSelected(key);
    // Show the pin: a sheet covering the map comes down to half height.
    if (index > 1) api.current?.snapTo(1);
  });
  const visiblePlaces = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return places.filter(({ name, kind }) => `${name} ${kind}`.toLocaleLowerCase().includes(search));
  }, [query]);
  const [source] = useState(() => new ListDataSource<Rows>({ isContentEqualByType: { place: (a, b) => a.data === b.data } }));
  useLayoutEffect(() => {
    source.replaceData(visiblePlaces.map((place): ListItem<Rows> => ({ key: place.key, type: "place", data: place })), true);
  }, [source, visiblePlaces]);
  const renderers = useMemo<ListRenderers<Rows>>(
    () => ({
      place: ({ item }) => (
        <View layout={{ paddingHorizontal: tokens.spacing.gutter }}>
          <ListRow.Root
            itemKey={item.data.key}
            label={item.data.name}
            description={item.data.kind}
            detail={item.data.distance}
            icon={hasIcon(item.data.icon) ? item.data.icon : undefined}
            iconTint={item.data.tint}
            onPress={() => select(item.data.key)}
          />
        </View>
      ),
    }),
    [tokens, select],
  );
  const chosen = visiblePlaces.find((place) => place.key === selected);

  return (
    <View layout={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View layout={{
        paddingLeft: insets.left + tokens.spacing.gutter,
        paddingRight: insets.right + tokens.spacing.gutter,
        paddingVertical: tokens.spacing.xs,
        gap: tokens.spacing.sm,
      }}>
        <Button.Root
          label={t.components}
          variant="secondary"
          layout={{ alignSelf: "flex-start", minHeight: 48 }}
          onPress={() => {
            if (navigation.getState().index > 0) navigation.goBack();
            else navigation.replace("Catalog");
          }}
        >
          <Button.Label>{`← ${t.components}`}</Button.Label>
        </Button.Root>
        <DemoIntro />
      </View>
      <PersistentSheet.Root
        label={t.sheet}
        handleLabel={t.handle}
        detentLabels={detents}
        expandLabel={t.expand}
        collapseLabel={t.collapse}
        value={index}
        onValueChange={setIndex}
        api={api}
        agentId="places-sheet"
      >
        <FakeMap places={visiblePlaces} selected={selected} onSelect={select} />
        <PersistentSheet.Follow>
          <IconButton.Root
            label={t.locate}
            icon={Platform.OS === "android" ? "arrow.up.right" : "location.fill"}
            variant="glass"
            onPress={() => {
              setSelected(null);
              announce(t.located);
            }}
          />
        </PersistentSheet.Follow>
        <PersistentSheet.Scrim />
        <PersistentSheet.Content>
          <PersistentSheet.Handle />
          <PersistentSheet.Title>{t.title}</PersistentSheet.Title>
          <View layout={{ paddingHorizontal: tokens.spacing.gutter, paddingBottom: tokens.spacing.md }}>
            <DemoSection title={t.example} description={t.exampleDescription}>
              <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
                {chosen
                  ? format(t.selected, { place: chosen.name })
                  : format(visiblePlaces.length === 1 ? t.singleResult : t.summary, {
                      count: visiblePlaces.length,
                      detent: detents[index] ?? "",
                    })}
              </Text>
              <SearchField.Root label={t.search} placeholder={t.search} clearLabel={t.clear} value={query} onValueChange={setQuery} />
              {visiblePlaces.length === 0 && <Text {...textStyle(tokens, "body", tokens.colors.muted)}>{t.empty}</Text>}
            </DemoSection>
          </View>
          <List layout={{ flex: 1 }} dataSource={source} renderers={renderers} estimatedItemSize={60} />
        </PersistentSheet.Content>
      </PersistentSheet.Root>
    </View>
  );
}

/** A drawn stand-in for a map: blocks, roads, water and tappable pins, no map SDK. */
function FakeMap({ places, selected, onSelect }: { places: readonly Place[]; selected: string | null; onSelect(key: string): void }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const road = { background: tokens.colors.surface };
  return (
    <View layout={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} style={{ background: tokens.colors.surfaceSecondary }}>
      <View layout={{ position: "absolute", left: "58%", right: 0, top: "60%", bottom: 0 }} style={{ background: tokens.colors.accentSoft }} />
      <View layout={{ position: "absolute", left: "30%", width: "24%", top: "26%", height: "16%" }} style={{ background: tokens.colors.successSoft, cornerRadius: 18 }} />
      <View layout={{ position: "absolute", left: 0, right: 0, top: "24%", height: 10 }} style={road} />
      <View layout={{ position: "absolute", left: 0, right: 0, top: "50%", height: 14 }} style={road} />
      <View layout={{ position: "absolute", top: 0, bottom: 0, left: "18%", width: 10 }} style={road} />
      <View layout={{ position: "absolute", top: 0, bottom: 0, left: "70%", width: 14 }} style={road} />
      <Semantics role="image" label={t.you} layout={{ position: "absolute", left: "46%", top: "44%", width: 22, height: 22, borderWidth: 3 }}
        style={{ background: tokens.colors.accent, cornerRadius: 11, borderColor: tokens.colors.background }} />
      {places.filter((place) => place.x && place.y).map((place) => (
        <PressSurface
          key={place.key}
          role="button"
          label={format(t.pin, { place: place.name })}
          selected={selected === place.key}
          onPress={() => onSelect(place.key)}
          feedback="opacity"
          layout={{ position: "absolute", left: place.x, top: place.y, width: 44, height: 44 }}
          surface={{ layout: { width: 44, height: 44, alignItems: "center", justifyContent: "center" } }}
        >
          {Platform.OS === "android" ? (
            <View
              layout={{ width: 20, height: 20, borderWidth: 3 }}
              style={{
                background: selected === place.key ? tokens.colors.danger : tokens.colors.accent,
                borderColor: tokens.colors.surface,
                cornerRadius: tokens.radius.full,
              }}
            />
          ) : (
            <Icon
              symbol="mappin.circle.fill"
              size={selected === place.key ? 36 : 28}
              color={selected === place.key ? tokens.colors.danger : tokens.colors.accent}
            />
          )}
        </PressSurface>
      ))}
    </View>
  );
}
