import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { Text } from "nitro-ui-renderer";
import { ActivityList, activityListPrimitive } from "nitro-blocks/activity-list";
import type { CatalogRoutes } from "../src/App";
import ActivityListDemo from "../src/demos/activity-list";

it("mounts and scrolls a native list of ten thousand activity records", async () => {
  const api = activityListPrimitive.createApi();
  const items = Array.from({ length: 10_000 }, (_, index) => ({
    id: String(index),
    title: "Test merchant",
    amount: { currency: "USD", minorUnits: -125 },
  }));
  const screen = await render(
    <ActivityList.Root
      api={api}
      label="Activity"
      emptyLabel="No activity"
      layout={{ height: 300 }}
      sections={[{ id: "today", label: "Today", items }]}
    />,
  );
  try {
    expect(api.current?.scrollTo("9999")).toBe("accepted");
    expect(api.current?.scrollTo("missing")).toBe("unavailable");
  } finally {
    await screen.unmount();
  }
});

it("requests each visible page once and preserves scrolling across appends", async () => {
  const api = activityListPrimitive.createApi();
  let requests = 0;
  const rows = Array.from({ length: 10 }, (_, index) => ({
    id: String(index),
    title: "Test merchant",
    amount: { currency: "USD", minorUnits: index },
  }));
  function Activity({ count }: { count: number }) {
    return (
      <ActivityList.Root
        api={api}
        label="Activity"
        emptyLabel="No activity"
        layout={{ height: 300 }}
        sections={[{ id: "today", label: "Today", items: rows.slice(0, count) }]}
        onEndReached={() => requests++}
      />
    );
  }
  const screen = await render(<Activity count={3} />);
  try {
    await waitFor(() => expect(requests).toBe(1));
    await screen.rerender(<Activity count={3} />);
    expect(requests).toBe(1);
    await screen.rerender(<Activity count={10} />);
    expect(api.current?.scrollTo("9")).toBe("accepted");
    await waitFor(() => expect(requests).toBe(2));
  } finally {
    await screen.unmount();
  }
});

it("keeps the accessible catalog exit on the wallet and transfer screens", async () => {
  const support = new ExampleSupport();
  const Stack = createStackNavigator<CatalogRoutes>();
  let route: string | undefined;
  const screen = await render(
    <NavigationContainer
      onStateChange={(state) => {
        route = state?.routes[state.index]?.name;
      }}
    >
      <Stack.Navigator initialRouteName="Component" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Catalog">{() => <Text>Components</Text>}</Stack.Screen>
        <Stack.Screen
          name="Component"
          initialParams={{ slug: "activity-list" }}
          component={ActivityListDemo}
        />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  try {
    await waitFor(() => expect(support.activateAccessibilityElement("Send money")).toBe(true));
    await waitFor(() =>
      expect(support.activateAccessibilityElement("Back to components")).toBe(true),
    );
    await waitFor(() => expect(route).toBe("Catalog"));
  } finally {
    await screen.unmount();
  }
});
