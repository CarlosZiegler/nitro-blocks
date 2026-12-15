import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createStackNavigator, useNavigation, useRoute } from "nitro-ui-navigation";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Sheet, sheetPrimitive, sheetRouteOptions } from "nitro-blocks/sheet";
import { launch } from "../launch";
import { activeRegistry } from "../tour/registry-holder";
import { useCopy } from "./copy";
import { Dashboard } from "./Dashboard";
import { AmountEntry, BankPanel, History } from "./Flows";
import { currencies, ledger, type Currency, type Transaction } from "./ledger";
import { BankContext, type BankRoutes, type Navigation, type Panel, type Tab } from "./state";

const Stack = createStackNavigator<BankRoutes>();
function Scope({ children }: { children: ReactNode }) {
  const nav = useNavigation();
  const route = useRoute();
  const [registry] = useState(createAgentRegistry);
  useLayoutEffect(() => {
    const focus = () => {
      registry.setForeground(route.key);
      activeRegistry.set(registry);
    };
    const blur = () => {
      registry.setForeground(null);
      if (activeRegistry.get() === registry) activeRegistry.set(null);
    };
    if (nav.isFocused()) focus();
    const offFocus = nav.addListener("focus", focus);
    const offBlur = nav.addListener("blur", blur);
    return () => {
      offFocus();
      offBlur();
      blur();
    };
  }, [nav, route.key, registry]);
  return (
    <AgentProvider route={route.key} registry={registry}>
      {children}
    </AgentProvider>
  );
}
function DashboardRoute() {
  return (
    <Scope>
      <Dashboard />
    </Scope>
  );
}
function HistoryRoute() {
  return (
    <Scope>
      <History />
    </Scope>
  );
}
function AmountRoute() {
  return (
    <Scope>
      <AmountEntry />
    </Scope>
  );
}
function PanelRoute() {
  return (
    <Scope>
      <BankPanel />
    </Scope>
  );
}

export function Showcase({ exit }: { exit(): void }) {
  const t = useCopy();
  const screen = launch.screen;
  const [tab, setTab] = useState<Tab>(
    screen === "analytics" ? "insights" : screen === "cards" ? "cards" : "home",
  );
  const [currency, setCurrency] = useState<Currency>("EUR");
  const [filters, setFilters] = useState<Currency[]>([...currencies]);
  const [card, setCard] = useState(0);
  const [frozen, setFrozen] = useState([false, false, false]);
  const [widgets, setWidgets] = useState({ monthly: true, watchlist: true });
  const [panel, setPanel] = useState<Panel | null>(null);
  const [transaction, setTransaction] = useState<Transaction>(ledger[0]!);
  const [review, setReview] = useState("");
  const navigation = useRef<Navigation | null>(null);
  const [sheet] = useState(sheetPrimitive.createApi);
  const [bridge] = useState(() => ({
    open: () => navigation.current?.navigate("Panel"),
    close: () => {
      const nav = navigation.current;
      if (nav?.getState().routes.at(-1)?.name === "Panel") nav.goBack();
    },
  }));
  function show(next: Panel, nav: Navigation) {
    navigation.current = nav;
    setPanel(next);
    sheet.current?.open();
  }
  function close() {
    sheet.current?.close();
  }
  const titles = {
    more: t.more,
    accounts: t.accounts,
    filters: t.filters,
    cardDetails: t.cardDetails,
    limits: t.limits,
    accountDetails: t.accountDetails,
    widgets: t.widgetTitle,
    review: t.review,
    transaction: t.details,
  };
  return (
    <BankContext.Provider
      value={{
        tab,
        setTab,
        currency,
        setCurrency,
        filters,
        setFilters,
        card,
        setCard,
        frozen,
        setFrozen,
        widgets,
        setWidgets,
        panel,
        show,
        close,
        transaction,
        setTransaction,
        review,
        setReview,
        exit,
      }}
    >
      <Sheet.Root
        api={sheet}
        label={t.details}
        title={panel ? titles[panel] : t.details}
        closeLabel={t.close}
        route={bridge}
      >
        <Stack.Navigator
          initialRouteName={
            screen === "transactions" ? "History" : screen === "amount" ? "Amount" : "Dashboard"
          }
          screenOptions={{ headerShown: false }}
        >
          <Stack.Screen
            name="Dashboard"
            component={DashboardRoute}
            options={{
              onAndroidBackPress: () => {
                exit();
                return true;
              },
            }}
          />
          <Stack.Screen name="History" component={HistoryRoute} />
          <Stack.Screen name="Amount" component={AmountRoute} initialParams={{ mode: "move" }} />
          <Stack.Screen
            name="Panel"
            component={PanelRoute}
            options={sheetRouteOptions({ variant: "stepped", detents: [0.5, 0.87] })}
          />
        </Stack.Navigator>
      </Sheet.Root>
    </BankContext.Provider>
  );
}
