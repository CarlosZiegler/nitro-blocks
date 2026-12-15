import { Component, type ReactNode } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { NavigationContainer } from "nitro-ui-navigation";
import { catalog } from "nitro-blocks/catalog";
import { ThemeProvider } from "nitro-blocks/theme";
import { PressTrackerProbe } from "../../../packages/nitro-blocks/src/native/actions/PressTrackerProbe.nitro";
import { CatalogStack } from "../src/App";
import { demos } from "../src/demos";

type Route = { name: string; params?: Record<string, unknown> };
type Navigation = {
  navigate(name: string, params?: object): void;
  goBack(): void;
  getCurrentRoute(): Route | undefined;
};

class Boundary extends Component<{ onError(error: unknown): void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The example's real catalog stack with its sheet scope, driven through the container ref. */
async function mountCatalog() {
  const errors: unknown[] = [];
  /** Every navigation state as "Route{params} > Route{params}". */
  const history: string[] = [];
  const container: { current: Navigation | null } = { current: null };
  await render(
    <ThemeProvider scheme="light">
      <Boundary onError={(error) => errors.push(error)}>
        <NavigationContainer
          onStateChange={(state) => {
            history.push((state?.routes ?? []).map((route) => route.name + (route.params ? JSON.stringify(route.params) : "")).join(" > "));
          }}
          ref={(ref) => {
            container.current = ref as unknown as Navigation | null;
          }}
        >
          <CatalogStack />
        </NavigationContainer>
      </Boundary>
    </ThemeProvider>,
  );
  await waitFor(() => expect(container.current?.getCurrentRoute()?.name).toBe("Catalog"));
  return { errors, history, navigation: container.current! };
}

// The harness hosts the stack outside the app's window root. There UIKit reverts a second push and
// pops the pushed screen after its transition, so these tests check the first push and each page's
// render. Opening a detail screen from a ListGroup row is checked with real taps on a simulator.
it("opens a component screen from a tap on a catalog row's title", async () => {
  const probe = new PressTrackerProbe();
  const { errors, history } = await mountCatalog();
  // Window hit-testing and the press tracker, the way a finger lands on the row's text.
  await waitFor(() => expect(probe.tapSemantics("Button")).toBe("pressed"));
  await waitFor(() => expect(history).toContain('Catalog > Component{"slug":"button"}'));
  expect(errors).toEqual([]);
});

it("renders every component page and its variants without an error", async () => {
  const { errors, navigation } = await mountCatalog();
  const slugs = catalog.map(({ slug }) => slug);
  expect(slugs.every((slug) => !!demos[slug])).toBe(true);
  for (const slug of slugs) {
    navigation.navigate("Component", { slug });
    await waitFor(() => expect(navigation.getCurrentRoute()?.params).toEqual({ slug }));
    // Let mount effects and the first layout pass run before the next page replaces it.
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 30));
    if (errors.length > 0) throw new Error(`${slug}: ${String(errors[0])}`);
  }
}, 60000);
