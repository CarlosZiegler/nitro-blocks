import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { isReduceMotionEnabled } from "nitro-blocks/semantics";
import { ThemeProvider, useTheme } from "nitro-blocks/theme";
import { reduceMotion } from "../../../packages/nitro-blocks/src/native/semantics/service";

it("reads and observes the system Reduce Motion preference through the kit's service", async () => {
  const system = isReduceMotionEnabled();
  expect(typeof system).toBe("boolean");
  const unsubscribe = reduceMotion.subscribe(() => {});
  expect(typeof unsubscribe).toBe("function");
  unsubscribe();

  const seen: boolean[] = [];
  function Probe() {
    seen.push(useTheme().reducedMotion);
    return <Text>{"Probe"}</Text>;
  }
  // The app may only add reduction: false follows the system, true always reduces.
  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion={false}>
      <Probe />
    </ThemeProvider>,
  );
  await waitFor(() => expect(seen.at(-1)).toBe(system));
  await mounted.rerender(
    <ThemeProvider scheme="light" reducedMotion>
      <Probe />
    </ThemeProvider>,
  );
  await waitFor(() => expect(seen.at(-1)).toBe(true));
  await mounted.unmount();
});
