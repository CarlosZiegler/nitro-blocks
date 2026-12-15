import { expect, it, render, waitFor } from "nitro-ui-harness";
import { isLiquidGlassSupported } from "nitro-ui-glass";
import { SearchField, searchFieldPrimitive } from "nitro-blocks/search-field";
import { ThemeProvider } from "nitro-blocks/theme";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("turns off native glass feedback and hit testing when search is disabled", async () => {
  if (!isLiquidGlassSupported) return;
  const probe = new EditorProbe();
  const api = searchFieldPrimitive.createApi();
  const example = (disabled: boolean, reducedMotion = false) => (
    <ThemeProvider scheme="light" glass reducedMotion={reducedMotion}>
      <SearchField.Root variant="glass" label="Catalog search" clearLabel="Clear search" disabled={disabled} api={api} />
    </ThemeProvider>
  );
  const mounted = await render(example(false));
  await waitFor(() => expect(probe.readGlass("Catalog search")).toEqual({ interactive: true, hitTesting: true }));
  await mounted.rerender(example(true));
  expect(api.current?.focus()).toBe("disabled");
  await waitFor(() => expect(probe.readGlass("Catalog search")).toEqual({ interactive: false, hitTesting: false }));
  // Reduced motion turns the glass reaction off; an enabled field still takes touches.
  await mounted.rerender(example(false, true));
  await waitFor(() => expect(probe.readGlass("Catalog search")).toEqual({ interactive: false, hitTesting: true }));
});
