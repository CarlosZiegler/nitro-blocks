import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Gooey } from "nitro-blocks/gooey";
import { ThemeProvider } from "nitro-blocks/theme";
import { reportGpu, sampleEffect, waitForFrames, waitForIdle } from "./effects-support";

function indicator(index: number, reducedMotion = false) {
  return (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <Gooey.Root label="Step" count={5} index={index} size="lg" />
    </ThemeProvider>
  );
}

it("springs the selection to a new index natively and rests once it settles", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(indicator(0));
  await waitForFrames("gooey", 1);
  await mounted.rerender(indicator(3));
  // Mid-flight the head is between the two segments.
  await waitFor(() => {
    const head = sampleEffect("gooey")?.head ?? 0;
    expect(head).toBeGreaterThan(0);
  });
  // The tail follows on a softer spring, so the link rests a little after the head arrives.
  expect((await waitForIdle("gooey")).head).toBe(3);
  await mounted.rerender(indicator(1, true));
  await waitFor(() => expect(sampleEffect("gooey")?.head).toBe(1));
  await mounted.unmount();
});

it("runs the loader on the GPU", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(
    <ThemeProvider scheme="dark">
      <Gooey.Root label="Loading" variant="loader" size="lg" />
    </ThemeProvider>,
  );
  const sample = await waitForFrames("gooey", 30);
  expect(sample.animated).toBe(true);
  reportGpu("gooey", sample);
  await mounted.unmount();
});
