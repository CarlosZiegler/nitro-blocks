import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigation, type StackNavigationProp } from "nitro-ui-navigation";
import { ScrollView, ScrollViewContent, Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  RangeSlider,
  rangeSliderPrimitive,
  type RangeValue,
} from "nitro-blocks/range-slider";
import { Sheet, sheetRouteOptions } from "nitro-blocks/sheet";
import { textStyle, useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "A nightly price filter: two thumbs over a live histogram, synced fields and an open-ended 1400+ maximum.",
    priceLabel: "Price range",
    priceSubtitle: "Nightly rate, includes all fees",
    minLabel: "Minimum",
    maxLabel: "Maximum",
    matchingPlaces: "{count} matching listings",
    openFiltersSheet: "Open filters sheet",
    filtersTitle: "Filters",
    closeFilters: "Close filters",
    clearAll: "Clear all",
    showResults: "Show {count} places",
    steppedTitle: "Steps and minimum distance",
    steppedDescription: "Thumbs snap to 5 km and stay at least 15 km apart.",
    distanceLabel: "Search radius",
    sizesTitle: "Sizes",
    smallLabel: "Compact range",
    largeLabel: "Large range",
    statesTitle: "States",
    statesDescription: "Disabled, keeping its range.",
    disabledLabel: "Locked budget",
    controllerTitle: "Controller",
    budgetLabel: "Monthly cap",
    incMin: "Min +40",
    decMax: "Max -40",
    resetRange: "Reset",
    committedReadout: "Committed: {low} – {high}",
    tooltipTitle: "Value tooltip while dragging",
    tooltipDescription: "A bubble above the active thumb shows the formatted value while you drag.",
    tooltipLabel: "Delivery radius",
    commitTitle: "Live vs commit updates",
    commitDescription: "The owner state below each slider shows when onValueChange arrives: on every step, or once when the finger lifts.",
    liveLabel: "Live updates",
    commitLabel: "Commit on release (default)",
    liveReadout: "Owner state: {low} – {high}",
  },
});

const PRICE_MIN = 0;
const PRICE_MAX = 1400;
const PRICE_HISTOGRAM = [
  1, 2, 4, 8, 15, 23, 31, 38, 42, 36, 30, 34, 27, 22,
  25, 19, 16, 18, 14, 12, 10, 9, 8, 7, 5, 4, 3, 2,
];

function countListingsInRange(range: RangeValue): number {
  const span = PRICE_MAX - PRICE_MIN;
  const binCount = PRICE_HISTOGRAM.length;
  let total = 0;
  for (let i = 0; i < binCount; i += 1) {
    const center = PRICE_MIN + ((i + 0.5) / binCount) * span;
    if (center >= range[0] && (range[1] >= PRICE_MAX || center <= range[1])) {
      total += PRICE_HISTOGRAM[i]!;
    }
  }
  return total;
}

export function filtersSheetOptions() {
  return sheetRouteOptions({ variant: "stepped", detents: [0.65, 1] });
}

type DemoNavigation = StackNavigationProp<CatalogRoutes>;
type FiltersContextValue = {
  range: RangeValue;
  setRange(next: RangeValue): void;
  committed: RangeValue;
  setCommitted(next: RangeValue): void;
  openSheet(): void;
  closeSheet(): void;
  setNavigation(navigation: DemoNavigation | undefined): void;
};

const FiltersContext = createContext<FiltersContextValue | null>(null);

export function FiltersSheetScope({ children }: { children: ReactNode }) {
  const navigation = useRef<DemoNavigation | undefined>(undefined);
  const [range, setRange] = useState<RangeValue>([180, 1400]);
  const [committed, setCommitted] = useState<RangeValue>([180, 1400]);

  const openSheet = useCallback(() => {
    navigation.current?.navigate("FiltersSheet");
  }, []);

  const closeSheet = useCallback(() => {
    const current = navigation.current;
    if (current?.getState().routes.at(-1)?.name === "FiltersSheet") current.pop();
  }, []);

  const setNavigation = useCallback((value: DemoNavigation | undefined) => {
    navigation.current = value;
  }, []);

  const value = useMemo<FiltersContextValue>(
    () => ({ range, setRange, committed, setCommitted, openSheet, closeSheet, setNavigation }),
    [range, committed, openSheet, closeSheet, setNavigation],
  );

  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function FiltersSheetContent() {
  const s = useStrings(strings);
  const { closeSheet } = useContext(FiltersContext)!;
  // The navigation route already presented the sheet. Scope its parts to this screen.
  return (
    <Sheet.Root
      label={s.openFiltersSheet}
      title={s.filtersTitle}
      closeLabel={s.closeFilters}
      defaultValue
      variant="stepped"
      route={{ open() {}, close: closeSheet }}
    >
      <FiltersContent />
    </Sheet.Root>
  );
}

function FiltersContent() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const filters = useContext(FiltersContext)!;
  const count = countListingsInRange(filters.range);

  return (
    <Sheet.Content>
      <Sheet.Handle />
      <Sheet.Title />
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent layout={{ gap: tokens.spacing.lg }}>
          <View layout={{ gap: tokens.spacing.xs }}>
            <Text {...textStyle(tokens, "headline", tokens.colors.overlayForeground)}>
              {s.priceLabel}
            </Text>
            <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
              {s.priceSubtitle}
            </Text>
          </View>
          <RangeSlider.Root
            label={s.priceLabel}
            minLabel={s.minLabel}
            maxLabel={s.maxLabel}
            min={PRICE_MIN}
            max={PRICE_MAX}
            step={20}
            minDistance={60}
            openEndedMax
            prefix="$"
            histogram={PRICE_HISTOGRAM}
            showFields
            value={filters.range}
            onValueChange={filters.setRange}
            onValueCommit={filters.setCommitted}
          />
        </ScrollViewContent>
      </ScrollView>
      <Sheet.Footer>
        <View
          layout={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: tokens.spacing.md,
          }}
        >
          <Button.Root
            label={s.clearAll}
            variant="ghost"
            onPress={() => {
              filters.setRange([PRICE_MIN, PRICE_MAX]);
              filters.setCommitted([PRICE_MIN, PRICE_MAX]);
            }}
          />
          <Button.Root
            label={format(s.showResults, { count })}
            variant="primary"
            onPress={filters.closeSheet}
          />
        </View>
      </Sheet.Footer>
      {bottom > 0 ? <View layout={{ height: bottom }} /> : null}
    </Sheet.Content>
  );
}

export default function RangeSliderDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const navigation = useNavigation<DemoNavigation>();
  const filters = useContext(FiltersContext)!;
  const { setNavigation } = filters;
  const api = useMemo(() => rangeSliderPrimitive.createApi(), []);
  const [liveRange, setLiveRange] = useState<RangeValue>([30, 70]);
  const [commitRange, setCommitRange] = useState<RangeValue>([30, 70]);

  useLayoutEffect(() => {
    setNavigation(navigation);
    return () => setNavigation(undefined);
  }, [setNavigation, navigation]);

  const count = countListingsInRange(filters.range);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <View layout={{ gap: tokens.spacing.md }}>
          <RangeSlider.Root
            label={s.priceLabel}
            minLabel={s.minLabel}
            maxLabel={s.maxLabel}
            min={PRICE_MIN}
            max={PRICE_MAX}
            step={20}
            minDistance={60}
            openEndedMax
            prefix="$"
            histogram={PRICE_HISTOGRAM}
            showFields
            value={filters.range}
            onValueChange={filters.setRange}
            onValueCommit={filters.setCommitted}
          />
          <View
            layout={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
              {format(s.matchingPlaces, { count })}
            </Text>
            <Button.Root
              label={s.openFiltersSheet}
              size="sm"
              variant="primary"
              onPress={filters.openSheet}
            />
          </View>
        </View>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.md }}>
          <RangeSlider.Root
            label={s.smallLabel}
            size="sm"
            defaultValue={[20, 75]}
            suffix="%"
          />
          <RangeSlider.Root
            label={s.largeLabel}
            size="lg"
            defaultValue={[30, 85]}
            suffix="%"
          />
        </View>
      </DemoSection>

      <DemoSection title={s.steppedTitle} description={s.steppedDescription}>
        <RangeSlider.Root
          label={s.distanceLabel}
          minLabel={s.minLabel}
          maxLabel={s.maxLabel}
          min={0}
          max={100}
          step={5}
          minDistance={15}
          defaultValue={[15, 70]}
          suffix=" km"
        />
      </DemoSection>

      <DemoSection title={s.tooltipTitle} description={s.tooltipDescription}>
        <RangeSlider.Root
          label={s.tooltipLabel}
          minLabel={s.minLabel}
          maxLabel={s.maxLabel}
          min={0}
          max={50}
          step={1}
          minDistance={5}
          defaultValue={[8, 32]}
          suffix=" km"
          showValueTooltip
        />
      </DemoSection>

      <DemoSection title={s.commitTitle} description={s.commitDescription}>
        <View layout={{ gap: tokens.spacing.xs }}>
          <RangeSlider.Root
            label={s.liveLabel}
            minLabel={s.minLabel}
            maxLabel={s.maxLabel}
            min={0}
            max={100}
            step={1}
            minDistance={5}
            value={liveRange}
            onValueChange={setLiveRange}
            updateOn="live"
            suffix="%"
          />
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(s.liveReadout, { low: liveRange[0], high: liveRange[1] })}
          </Text>
        </View>
        <View layout={{ gap: tokens.spacing.xs }}>
          <RangeSlider.Root
            label={s.commitLabel}
            minLabel={s.minLabel}
            maxLabel={s.maxLabel}
            min={0}
            max={100}
            step={1}
            minDistance={5}
            value={commitRange}
            onValueChange={setCommitRange}
            updateOn="commit"
            suffix="%"
          />
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(s.liveReadout, { low: commitRange[0], high: commitRange[1] })}
          </Text>
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <RangeSlider.Root
          label={s.disabledLabel}
          defaultValue={[200, 900]}
          min={0}
          max={1200}
          prefix="$"
          disabled
        />
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <RangeSlider.Root
          label={s.budgetLabel}
          minLabel={s.minLabel}
          maxLabel={s.maxLabel}
          min={0}
          max={1000}
          step={40}
          minDistance={80}
          defaultValue={[160, 720]}
          prefix="$"
          api={api}
        />
        <DemoRow>
          <Button.Root
            label={s.incMin}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.incrementMin("api");
            }}
          />
          <Button.Root
            label={s.decMax}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.decrementMax("api");
            }}
          />
          <Button.Root
            label={s.resetRange}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.reset("api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
