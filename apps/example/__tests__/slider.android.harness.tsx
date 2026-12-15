import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import type { ActionSource } from "nitro-blocks/core";
import { Slider } from "nitro-blocks/slider";

it("commits once when a Material Slider tap generates two tracking starts", async () => {
  const changes: [number, ActionSource][] = [];
  const commits: [number, ActionSource][] = [];
  const mounted = await render(
    <Slider.Root
      label="Tap gain"
      step={10}
      defaultValue={0}
      onValueChange={(value, details) => changes.push([value, details.source])}
      onValueCommit={(value, details) => commits.push([value, details.source])}
    />,
  );
  try {
    const support = new ExampleSupport();
    // The view midpoint also bisects the track, regardless of horizontal padding.
    await waitFor(() => expect(support.tapNativeView("Tap gain", 0.5)).toBe(true));
    expect(changes).toEqual([[50, "user"]]);
    expect(commits).toEqual([[50, "user"]]);
  } finally {
    await mounted.unmount();
  }
});
