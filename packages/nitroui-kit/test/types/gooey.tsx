import { Gooey, gooeyPrimitive, useGooeyPart } from "../../src/components/gooey";

const api = gooeyPrimitive.createApi();
<Gooey.Root label="Step" count={5} index={2} valueText="Step 3 of 5" size="lg" api={api} />;
<Gooey.Root label="Loading" variant="loader" busyLabel="Loading" tone="spectrum" />;
const index: number | undefined = api.current?.getState().index;
void index;

// @ts-expect-error A label is required.
<Gooey.Root count={3} />;
// @ts-expect-error Variants are indicator and loader.
<Gooey.Root label="Step" variant="tabs" />;

function CustomPart() {
  useGooeyPart({ part: "blobs" }, "root");
  return null;
}
void CustomPart;
