import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { LiquidMetal } from "nitro-blocks/liquid-metal";
import { ThemeProvider } from "nitro-blocks/theme";
import { reportGpu, sampleEffect, waitForFrames } from "./effects-support";

function metal(scheme: "light" | "dark", reducedMotion = false) {
  return (
    <ThemeProvider scheme={scheme} reducedMotion={reducedMotion}>
      <LiquidMetal.Root layout={{ width: 280, height: 52, alignItems: "center", justifyContent: "center" }}>
        <Text>Upgrade</Text>
      </LiquidMetal.Root>
    </ThemeProvider>
  );
}

it("flows behind its content and holds still under reduced motion", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(metal("light"));
  reportGpu("liquidMetal", await waitForFrames("liquidMetal", 30));
  await mounted.rerender(metal("dark", true));
  await waitFor(() => {
    const sample = sampleEffect("liquidMetal");
    expect(sample?.animated).toBe(false);
    expect(sample?.running).toBe(false);
  });
  await mounted.unmount();
});
