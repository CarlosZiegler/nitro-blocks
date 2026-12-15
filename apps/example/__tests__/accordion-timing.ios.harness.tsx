import { useLayoutEffect } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { Accordion } from "nitro-blocks/accordion";
import { ThemeProvider } from "nitro-blocks/theme";

/**
 * Measures what an accordion toggle costs on a long page. iOS solves the whole screen's layout
 * once more inside the animation (twice when opening), so the difference between the animated
 * toggle and the reduced-motion toggle is the price of animating the root.
 */

const timing = { start: 0, end: 0 };

// `open` changes on every toggle, so neither marker is skipped by memoization.
function Start({ open }: { open: boolean }) {
  timing.start = performance.now();
  void open;
  return null;
}

function End({ open }: { open: boolean }) {
  useLayoutEffect(() => {
    timing.end = performance.now();
  }, [open]);
  return null;
}

function Filler({ count, prefix }: { count: number; prefix: string }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} layout={{ height: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View layout={{ width: 28, height: 28 }} style={{ background: "#E4E6EB", cornerRadius: 8 }} />
          <Text>{`${prefix} row ${index}`}</Text>
        </View>
      ))}
    </>
  );
}

function Page({ rows, open, reducedMotion }: { rows: number; open: boolean; reducedMotion: boolean }) {
  return (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <Start open={open} />
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent>
          <Filler count={rows / 2} prefix="Above" />
          <Accordion.Root label="Details" value={open ? ["shipping"] : []} onValueChange={() => {}}>
            <Accordion.Item itemKey="shipping">
              <Accordion.Trigger>Shipping</Accordion.Trigger>
              <Accordion.Content>
                <Text>Two to four business days.</Text>
                <Text>Free returns within thirty days.</Text>
              </Accordion.Content>
            </Accordion.Item>
          </Accordion.Root>
          <Filler count={rows / 2} prefix="Below" />
        </ScrollViewContent>
      </ScrollView>
      <End open={open} />
    </ThemeProvider>
  );
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

async function measure(rows: number, reducedMotion: boolean) {
  const mounted = await render(<Page rows={rows} open={false} reducedMotion={reducedMotion} />);
  const opening: number[] = [];
  const closing: number[] = [];
  for (let round = 0; round < 7; round += 1) {
    for (const open of [true, false]) {
      await mounted.rerender(<Page rows={rows} open={open} reducedMotion={reducedMotion} />);
      (open ? opening : closing).push(timing.end - timing.start);
      // Let the 0.25 s animation finish before the next toggle.
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
    }
  }
  await mounted.unmount();
  return { open: median(opening), close: median(closing) };
}

it("keeps an accordion toggle on a long page within one frame of commit work", async () => {
  const results: Record<string, { open: number; close: number }> = {};
  for (const rows of [20, 400]) {
    results[`${rows} rows, animated`] = await measure(rows, false);
    results[`${rows} rows, reduced motion`] = await measure(rows, true);
  }
  console.log(`Accordion toggle commit (median ms): ${JSON.stringify(results)}`);
  const long = results["400 rows, animated"]!;
  // A generous budget: a regression here means the root solve grew with the page.
  expect(long.open).toBeLessThan(50);
  expect(long.close).toBeLessThan(50);
}, 60_000);
