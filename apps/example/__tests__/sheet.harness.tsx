import SheetDemo, { SheetDemoScope, SheetRouteContent, sheetDemoOptions, type SheetDemoParams } from "../src/demos/sheet";
import { FiltersSheetScope } from "../src/demos/range-slider";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Sheet, sheetPrimitive, sheetRouteOptions } from "nitro-blocks/sheet";

const Stack = createStackNavigator<{ Home: undefined; Sheet: undefined }>();
const options = sheetRouteOptions({ variant: "half" });

it("opens and closes a native modal route with foreground-scoped actions", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const api = sheetPrimitive.createApi();
  let open = () => {};
  let close = () => {};
  const changes: string[] = [];
  const view = await render(
    <AgentProvider route="route" registry={registry}>
      <Sheet.Root
        route={{ open: () => open(), close: () => close() }}
        api={api}
        onValueChange={(value, details) => changes.push(`${value}:${details.source}`)}
        label="Open sheet"
        title="Draft"
        closeLabel="Close sheet"
      >
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Home">
              {({ navigation }) => {
                open = () => navigation.navigate("Sheet");
                close = () => navigation.goBack();
                return <Sheet.Trigger />;
              }}
            </Stack.Screen>
            <Stack.Screen name="Sheet" options={options}>
              {() => (
                <Sheet.Content>
                  <Sheet.Title />
                  <Sheet.Handle />
                </Sheet.Content>
              )}
            </Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </Sheet.Root>
    </AgentProvider>,
  );
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog", name: "Draft" })).toHaveLength(1));
  const [control] = registry.query({ role: "dialog", name: "Draft" });
  expect(registry.query({ name: "Open sheet" })).toHaveLength(0);
  expect(await registry.act({ steps: [{ ref: control.ref, action: "close" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => expect(registry.query({ name: "Open sheet" })).toHaveLength(1));
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  await view.unmount();
  expect(changes).toEqual(["true:api", "false:agent", "true:api"]);
  expect(api.current).toBeUndefined();
});

// Known upstream bug: on Android, unmounting this stack after it presented the sheet throws
// "Cannot remove Fragment attached to a different FragmentManager" in
// nitro-ui-navigation 0.2.1 (HybridNavigationStack.removeFromParent). Run it again once that is fixed.
const itUnlessAndroid = Platform.OS === "android" ? it.skip : it;

itUnlessAndroid("presents and closes the example app's routed sheet content", async () => {
  const DemoStack = createStackNavigator<{ Home: undefined; SheetDemo: SheetDemoParams }>();
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <SheetDemoScope>
        <FiltersSheetScope>
          <NavigationContainer>
            <DemoStack.Navigator screenOptions={{ headerShown: false }}>
              <DemoStack.Screen name="Home" component={SheetDemo} />
              <DemoStack.Screen name="SheetDemo"
                options={({ route }) => sheetDemoOptions(route.params)}
                component={SheetRouteContent}
              />
            </DemoStack.Navigator>
          </NavigationContainer>
        </FiltersSheetScope>
      </SheetDemoScope>
    </AgentProvider>,
  );
  const [trigger] = registry.query({ name: "Open resizable sheet", role: "button" });
  expect(await registry.act({ steps: [{ ref: trigger.ref, action: "open" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "dialog", name: "Edit draft" })).toHaveLength(1));
  const [sheet] = registry.query({ role: "dialog" });
  expect(await registry.act({ steps: [{ ref: sheet.ref, action: "close" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(0));
  await mounted.unmount();
});
