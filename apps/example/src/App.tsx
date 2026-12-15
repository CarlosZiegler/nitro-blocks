import { createContext, useContext, useCallback, useRef, useState } from "react";
import { Platform } from "nitro-ui-core";
import {
  createBottomTabNavigator,
  createStackNavigator,
  NavigationContainer,
} from "nitro-ui-navigation";
import { findEntry } from "nitro-blocks/catalog";
import { ThemeProvider, useTheme } from "nitro-blocks/theme";
import {
  SheetDemoScope,
  SheetRouteContent,
  sheetDemoOptions,
  type SheetDemoParams,
} from "./demos/sheet";
import {
  FiltersSheetContent,
  FiltersSheetScope,
  filtersSheetOptions,
} from "./demos/range-slider";
import { AppUpdates, AppUpdatesScreen, appUpdateLabels } from "./AppUpdates";
import { demos } from "./demos";
import { updatesDemoEntry } from "./demos/updates";
import { foldablesDemoEntry } from "./demos/foldables";
import { isDemoVisible } from "./demos/registry";
import { defineStrings, useStrings } from "./i18n";
import { launch } from "./launch";
import { useOtaStartup } from "./ota";
import { Showcase } from "./showcase/Showcase";
import { CatalogScreen } from "./screens/CatalogScreen";
import { ComponentScreen, unavailableDemoStrings } from "./screens/ComponentScreen";
import { RefreshScreen } from "./screens/RefreshScreen";
import { ChartBenchScreen } from "./screens/ChartBenchScreen";
import { DetailScreen, type DetailParams } from "./shell/DetailScreen";
import { ThemeScreen } from "./screens/ThemeScreen";
import { useResolvedScheme, useSettings } from "./settings";
import { themePresets } from "./theme-presets";
import { TourRunner, type TourNavigation } from "./tour/TourRunner";
import { interactionTour, sweepTour } from "./tour/interactions";
import { tours } from "./tour/scripts";

const strings = defineStrings({
  en: { components: "Components", theme: "Theme lab" },
});

export type CatalogRoutes = {
  Catalog: undefined;
  Component: { slug: string };
  SheetDemo: SheetDemoParams;
  FiltersSheet: undefined;
  Detail: DetailParams;
  Refresh: { title: string };
  ChartBench: undefined;
};
type RootTabs = { Components: undefined; Theme: undefined };
type ThemeRoutes = { ThemeHome: undefined; AppUpdates: undefined };

const Tab = createBottomTabNavigator<RootTabs>();
const Stack = createStackNavigator<CatalogRoutes>();
const ThemeStackNavigator = createStackNavigator<ThemeRoutes>();

const ShowcaseEntry = createContext<() => void>(() => {});

const unavailableLaunchSlug =
  launch.route && !isDemoVisible(launch.route) ? launch.route : undefined;

/** The catalog, component and detail screens. Exported for the harness flow tests. */
export function CatalogStack() {
  const openShowcase = useContext(ShowcaseEntry);
  const { tokens } = useTheme();
  const { unavailable } = useStrings(unavailableDemoStrings);
  const [initialRoute] = useState(() =>
    !unavailableLaunchSlug &&
    launch.route &&
    (launch.route === updatesDemoEntry.slug ||
      launch.route === foldablesDemoEntry.slug ||
      findEntry(launch.route))
      ? launch.route
      : undefined,
  );
  return (
    <SheetDemoScope>
      <FiltersSheetScope>
        <Stack.Navigator
          initialRouteName={launch.route === "chart-bench" ? "ChartBench" : initialRoute ? "Component" : "Catalog"}
          screenOptions={{ headerTintColor: tokens.colors.accent }}
        >
          <Stack.Screen name="Catalog" options={{ headerShown: false }}>
            {({ navigation }) => <CatalogScreen openShowcase={openShowcase} navigation={navigation} />}
          </Stack.Screen>
          <Stack.Screen
            name="Component"
            initialParams={initialRoute ? { slug: initialRoute } : undefined}
            options={({ route, navigation }) => {
              const { slug } = route.params;
              if (!isDemoVisible(slug)) return { title: unavailable };
              if (slug === "activity-list" || slug === "persistent-sheet") {
                return {
                  headerShown: false,
                  onAndroidBackPress: () => {
                    if (navigation.getState().index > 0) navigation.goBack();
                    else navigation.replace("Catalog");
                  },
                };
              }
              return {
                title:
                  slug === updatesDemoEntry.slug
                    ? updatesDemoEntry.title
                    : slug === foldablesDemoEntry.slug
                      ? foldablesDemoEntry.title
                      : (findEntry(slug)?.name ?? ""),
              };
            }}
          >
            {({ route }) => <ComponentScreen slug={route.params.slug} />}
          </Stack.Screen>
          <Stack.Screen
            name="Detail"
            options={({ route }) => ({ title: route.params.title })}
            component={DetailScreen}
          />
          <Stack.Screen
            name="Refresh"
            options={({ route }) => ({ title: route.params.title })}
            component={RefreshScreen}
          />
          <Stack.Screen name="ChartBench" options={{ title: "Chart benchmarks" }} component={ChartBenchScreen} />
          <Stack.Screen
            name="SheetDemo"
            options={({ route }) => sheetDemoOptions(route.params)}
            component={SheetRouteContent}
          />
          <Stack.Screen
            name="FiltersSheet"
            options={filtersSheetOptions}
            component={FiltersSheetContent}
          />
        </Stack.Navigator>
      </FiltersSheetScope>
    </SheetDemoScope>
  );
}

/** The Theme tab doubles as the example's settings: its About section opens App updates. */
function ThemeStack() {
  const { tokens } = useTheme();
  return (
    <ThemeStackNavigator.Navigator screenOptions={{ headerTintColor: tokens.colors.accent }}>
      <ThemeStackNavigator.Screen name="ThemeHome" options={{ headerShown: false }}>
        {({ navigation }) => <ThemeScreen openUpdates={() => navigation.navigate("AppUpdates")} />}
      </ThemeStackNavigator.Screen>
      <ThemeStackNavigator.Screen
        name="AppUpdates"
        options={{ title: appUpdateLabels.title }}
        component={AppUpdatesScreen}
      />
    </ThemeStackNavigator.Navigator>
  );
}

function launchedTour() {
  if (!launch.tour) return undefined;
  if (unavailableLaunchSlug) return undefined;
  if (launch.route && launch.tour === "interaction") return interactionTour(launch.route);
  if (launch.route && launch.tour === "sweep") return sweepTour(launch.route);
  return tours[launch.tour];
}

const tour = launchedTour();

const unavailableLaunchState = unavailableLaunchSlug
  ? {
      routes: [
        {
          name: "Components",
          state: {
            index: 1,
            routes: [
              { name: "Catalog" },
              { name: "Component", params: { slug: unavailableLaunchSlug } },
            ],
          },
        },
      ],
    }
  : undefined;

function Root() {
  const t = useStrings(strings);
  const [bank, setBank] = useState(launch.route === "showcase");
  const enter = useCallback(() => setBank(true), []);
  const exit = useCallback(() => setBank(false), []);
  const navigationRef = useRef<TourNavigation | null>(null);
  const navigation = useCallback(() => navigationRef.current, []);
  return (
    <>
      <ShowcaseEntry.Provider value={enter}>
        <NavigationContainer
          key={bank ? "fernway" : "library"}
          initialState={bank ? undefined : unavailableLaunchState}
          ref={(container) => {
            navigationRef.current = container && {
              // The tour names routes at runtime; React Navigation validates them.
              navigate: (name, params) =>
                container.navigate(...([name, params] as never as [never])),
              goBack: () => container.goBack(),
            };
          }}
        >
          {bank ? (
            <Showcase exit={exit} />
          ) : (
            <Tab.Navigator initialRouteName={launch.route === "theme-lab" ? "Theme" : "Components"}>
              <Tab.Screen
                name="Components"
                component={CatalogStack}
                options={{
                  title: t.components,
                  tabBarIcon: Platform.select({
                    ios: { sfSymbol: "square.grid.2x2" },
                    android: undefined,
                  }),
                }}
              />
              <Tab.Screen
                name="Theme"
                component={ThemeStack}
                options={{
                  title: t.theme,
                  tabBarIcon: Platform.select({
                    ios: { sfSymbol: "paintpalette" },
                    android: undefined,
                  }),
                }}
              />
            </Tab.Navigator>
          )}
        </NavigationContainer>
      </ShowcaseEntry.Provider>
      {tour ? <TourRunner script={tour} navigation={navigation} /> : null}
    </>
  );
}

export function App() {
  const { glass, preset } = useSettings();
  const scheme = useResolvedScheme();
  useOtaStartup();
  const Presentation = launch.present && launch.route ? demos[launch.route] : undefined;
  return (
    <ThemeProvider scheme={scheme} theme={themePresets[preset]} glass={glass}>
      {Presentation ? (
        <Presentation />
      ) : (
        <AppUpdates>
          <Root />
        </AppUpdates>
      )}
    </ThemeProvider>
  );
}
