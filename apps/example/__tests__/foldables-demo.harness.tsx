import { createRef, type ComponentRef } from "react";
import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { resetMockWindowLayout, setMockWindowLayout } from "nitro-blocks-foldable/testing";
import { NavigationContainer } from "nitro-ui-navigation";
import { AgentProvider } from "nitro-blocks/agent";
import { createTestRegistry } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import FoldablesDemo from "../src/demos/foldables";

it("keeps all Foldables tabs usable on a phone without a hinge", async () => {
  const support = new ExampleSupport();
  const navigation = createRef<ComponentRef<typeof NavigationContainer>>();
  const registry = createTestRegistry();
  registry.setForeground("foldables");
  const find = (name: string) => registry.query({ name })[0];
  setMockWindowLayout("phone");

  try {
    await render(
      <ThemeProvider scheme="light">
        <AgentProvider route="foldables" registry={registry}>
          <NavigationContainer ref={navigation}>
            <FoldablesDemo />
          </NavigationContainer>
        </AgentProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(find("Not a foldable device")).toBeDefined();
      expect(find("Stream the hinge angle")?.state?.disabled).toBe(true);
    });

    for (const [tab, control] of [
      ["book", "Trip to Lisbon"],
      ["tabletop", "Daily goal"],
      ["split", "Trip to Lisbon"],
    ] as const) {
      const tabs = find("Foldables demo");
      expect(tabs).toBeDefined();
      expect(await registry.act({ steps: [{ ref: tabs!.ref, action: "select", args: tab }] })).toEqual([
        { status: "accepted" },
      ]);
      await waitFor(() => expect(find(control)).toBeDefined());
    }

    const noteAccessibilityLabel =
      "Trip to Lisbon, Book the tram tour, pack the light jacket and confirm the dinner on Friday at eight.";
    await waitFor(() => expect(navigation.current?.getCurrentRoute()?.name).toBe("Notes"));
    await waitFor(() => expect(support.activateAccessibilityElement(noteAccessibilityLabel)).toBe(true));
    await waitFor(() => {
      expect(navigation.current?.getCurrentRoute()).toMatchObject({
        name: "Note",
        params: { key: "trip" },
      });
    });
  } finally {
    resetMockWindowLayout();
  }
});
