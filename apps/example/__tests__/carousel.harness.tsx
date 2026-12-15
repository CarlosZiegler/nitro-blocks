import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import {
  Carousel,
  carouselPrimitive,
  PageIndicator,
  pageIndicatorPrimitive,
  type CarouselChangeReason,
} from "nitro-blocks/carousel";
import { Button } from "nitro-blocks/button";
import { ThemeProvider } from "nitro-blocks/theme";

type Row = { id: string };
const rows = (count: number): Row[] => Array.from({ length: count }, (_, index) => ({ id: `row-${index}` }));
const viewportWidth = 300;
const itemWidth = 240;
const position = (index: number, count: number) => `${index} of ${count}`;

function harness(element: React.ReactNode) {
  return (
    <ThemeProvider scheme="light">
      <View layout={{ width: viewportWidth }}>{element}</View>
    </ThemeProvider>
  );
}

/** The x of an item's frame in the window, through the strip's scroll offset. */
function windowX(view: ViewRef | null | undefined) {
  return view?.getFrameInWindow().x ?? Number.NaN;
}

it("mounts only the items near the viewport and centers the selected one with a peek", async () => {
  const views = new Map<string, ViewRef>();
  const capture = (id: string) => (view: ViewRef | null) => {
    if (view) views.set(id, view);
    else views.delete(id);
  };
  const host: Record<string, ViewRef | null> = {};
  const mounted = await render(
    harness(
      <View ref={(view) => { host.root = view; }}>
        <Carousel.Root
          label="Large"
          items={rows(1000)}
          getKey={(row) => row.id}
          renderItem={(row) => <View ref={capture(row.id)} layout={{ flex: 1 }} />}
          itemWidth={itemWidth}
          gap={10}
          height={120}
          defaultValue={500}
          positionLabel={position}
        />
      </View>,
    ),
  );
  await waitFor(() => expect(views.has("row-500")).toBe(true));
  // The selected item, two on each side, and the peeking neighbours: never the whole list.
  expect(views.size).toBeLessThanOrEqual(9);
  expect(views.has("row-0")).toBe(false);
  const left = windowX(host.root);
  await waitFor(() => expect(windowX(views.get("row-500")) - left).toBeCloseTo((viewportWidth - itemWidth) / 2, 0));
  await mounted.unmount();
});

it("moves with the controller and the agent, reporting who asked and why", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const api = carouselPrimitive.createApi();
  const changes: Array<[number, string, CarouselChangeReason]> = [];
  const settled: number[] = [];
  const mounted = await render(
    harness(
      <AgentProvider registry={registry} route="route">
        <Carousel.Root
          label="Trips"
          items={rows(5)}
          getKey={(row) => row.id}
          renderItem={() => <View layout={{ flex: 1 }} />}
          itemLabel={(row) => row.id}
          positionLabel={position}
          itemWidth={itemWidth}
          height={100}
          api={api}
          agentId="trips"
          onValueChange={(index, details) => changes.push([index, details.source, details.reason])}
          onSettle={(index) => settled.push(index)}
        />
      </AgentProvider>,
    ),
  );
  expect(api.current?.next()).toBe("accepted");
  await waitFor(() => expect(settled).toContain(1), { timeout: 3000 });
  const [control] = registry.query({ name: "Trips" });
  expect(control?.value).toBe(1);
  expect(await registry.act({ steps: [{ ref: control!.ref, action: "select", args: 4 }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(settled).toContain(4), { timeout: 3000 });
  expect(await registry.act({ steps: [{ ref: control!.ref, action: "next" }] })).toEqual([{ status: "unavailable" }]);
  expect(changes).toEqual([
    [1, "api", "command"],
    [4, "agent", "command"],
  ]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("loops from the last item to the first in the forward direction", async () => {
  const api = carouselPrimitive.createApi();
  const copies = new Map<string, Set<ViewRef>>();
  const settled: number[] = [];
  const host: Record<string, ViewRef | null> = {};
  const mounted = await render(
    harness(
      <View ref={(view) => { host.root = view; }}>
        <Carousel.Root
          label="Loop"
          items={rows(3)}
          getKey={(row) => row.id}
          renderItem={(row) => (
            <View
              ref={(view) => {
                if (!view) return;
                const set = copies.get(row.id) ?? new Set<ViewRef>();
                set.add(view);
                copies.set(row.id, set);
                return () => {
                  set.delete(view);
                };
              }}
              layout={{ flex: 1 }}
            />
          )}
          itemWidth={itemWidth}
          height={100}
          loop
          defaultValue={2}
          api={api}
          onSettle={(index) => settled.push(index)}
        />
      </View>,
    ),
  );
  await waitFor(() => expect(copies.get("row-2")?.size ?? 0).toBeGreaterThan(0));
  expect(api.current?.next()).toBe("accepted");
  await waitFor(() => expect(settled).toContain(0), { timeout: 3000 });
  // A copy of the first item now rests centered, entering from the right of the last one.
  const left = windowX(host.root);
  const centered = () =>
    [...(copies.get("row-0") ?? [])].some((view) => Math.abs(windowX(view) - left - (viewportWidth - itemWidth) / 2) < 1);
  await waitFor(() => expect(centered()).toBe(true));
  await mounted.unmount();
});

it("steps with VoiceOver and settles a swipe on the neighbour, sending declined swipes back", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();
  const changes: Array<[number, CarouselChangeReason]> = [];
  const settled: number[] = [];
  let decline = false;
  const mounted = await render(
    harness(
      <Carousel.Root
        label="Adjustable"
        items={rows(4)}
        getKey={(row) => row.id}
        renderItem={() => <View layout={{ flex: 1 }} />}
        itemLabel={(row) => row.id}
        positionLabel={position}
        itemWidth={itemWidth}
        height={100}
        onValueChange={(index, details) => {
          changes.push([index, details.reason]);
          if (decline) details.preventDefault();
        }}
        onSettle={(index) => settled.push(index)}
      />,
    ),
  );
  await waitFor(() => expect(support.accessibilityValueOf("Adjustable")).toBe("row-0, 1 of 4"));
  expect(support.adjustAccessibilityElement("Adjustable", true)).toBe(true);
  await waitFor(() => expect(support.accessibilityValueOf("Adjustable")).toBe("row-1, 2 of 4"));
  await waitFor(() => expect(changes).toEqual([[1, "accessibility"]]));
  // A drag catches a moving strip at its nearest item, so flick once the step has landed.
  await waitFor(() => expect(settled).toContain(1), { timeout: 3000 });
  // A flick to the left moves one item forward.
  expect(support.releaseHorizontalDrag("Adjustable", 40, 1.2)).toBe(true);
  await waitFor(() => expect(changes.at(-1)).toEqual([2, "swipe"]));
  decline = true;
  expect(support.releaseHorizontalDrag("Adjustable", 40, 1.2)).toBe(true);
  await waitFor(() => expect(changes.at(-1)).toEqual([3, "swipe"]));
  // The owner declined: the strip returns to item 2.
  await waitFor(() => expect(support.accessibilityValueOf("Adjustable")).toBe("row-2, 3 of 4"));
  await mounted.unmount();
});

it("a standalone page indicator selects through the controller with the indicator reason", async () => {
  const api = pageIndicatorPrimitive.createApi();
  const reasons: string[] = [];
  const mounted = await render(
    harness(
      <PageIndicator.Root
        count={6}
        label="Pages"
        api={api}
        positionLabel={position}
        onValueChange={(_, details) => reasons.push(`${details.source}:${details.reason}`)}
      />,
    ),
  );
  expect(api.current?.select(3)).toBe("accepted");
  expect(api.current?.next()).toBe("accepted");
  expect(api.current?.select(9)).toBe("unavailable");
  expect(reasons).toEqual(["api:indicator", "api:indicator"]);
  if (Platform.OS === "ios") {
    const support = new ExampleSupport();
    await waitFor(() => expect(support.accessibilityValueOf("Pages")).toBe("5 of 6"));
    expect(support.adjustAccessibilityElement("Pages", false)).toBe(true);
    await waitFor(() => expect(support.accessibilityValueOf("Pages")).toBe("4 of 6"));
    expect(reasons.at(-1)).toBe("user:indicator");
  }
  await mounted.unmount();
});

it("pauses Android autoplay while a child receives a held touch and restarts after release", async () => {
  if (Platform.OS !== "android") return;
  const support = new ExampleSupport();
  const changes: CarouselChangeReason[] = [];
  const pressed: string[] = [];
  const mounted = await render(harness(
    <Carousel.Root
      label="Autoplay strip"
      items={rows(3)}
      getKey={(row) => row.id}
      renderItem={(row) => (
        <Button.Root
          label={row.id}
          layout={{ width: viewportWidth, height: 48 }}
          onPress={() => { pressed.push(row.id); }}
        />
      )}
      itemWidth={viewportWidth}
      height={48}
      autoplayInterval={1}
      accessibilityMode="items"
      onValueChange={(_, details) => changes.push(details.reason)}
    >
      <Carousel.Viewport />
    </Carousel.Root>,
  ));
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  try {
    await waitFor(() => expect(support.tapNativeView("row-0", 0.5)).toBe(true));
    await waitFor(() => expect(pressed).toEqual(["row-0"]));
    expect(support.dispatchNativeTouch("Autoplay strip", "down", 0.5, 0.5)).toBe(true);
    await wait(1200);
    expect(changes).toEqual([]);
    expect(support.dispatchNativeTouch("Autoplay strip", "up", 0.5, 0.5)).toBe(true);
    await wait(150);
    expect(changes).toEqual([]);
    expect(pressed).toEqual(["row-0", "row-0"]);
    await waitFor(() => expect(changes[0]).toBe("autoplay"), { timeout: 2000 });
  } finally {
    await mounted.unmount();
  }
});
