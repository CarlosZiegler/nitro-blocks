import { BorderBeam, borderBeamPrimitive, useBorderBeamPart, type BorderBeamProps } from "../../src/components/border-beam";

const api = borderBeamPrimitive.createApi();

const styles = {
  root: ({ tokens, state }) => ({ style: { background: state.active ? tokens.colors.surface : undefined } }),
  beam: ({ size }) => ({ layout: size === "lg" ? { margin: 2 } : {} }),
} satisfies BorderBeamProps["styles"];

<BorderBeam.Root api={api} size="sm" tone="spectrum" colors={["#0054C6", "#7C3AED"]} speed={0.8} strength={0.6} styles={styles} />;
<BorderBeam.Root active onActiveChange={(active, details) => (active ? undefined : details.preventDefault())} />;
api.current?.setActive(false, "agent");

// @ts-expect-error Sizes are sm, md and lg.
<BorderBeam.Root size="xl" />;
// @ts-expect-error Tones name a color source, not a color.
<BorderBeam.Root tone="#FF0000" />;
// @ts-expect-error Styles keys must be BorderBeam parts.
<BorderBeam.Root styles={{ glow: () => ({}) }} />;
// @ts-expect-error setActive takes a boolean.
api.current?.setActive("on");

function CustomPart() {
  useBorderBeamPart({ part: "beam" }, "root");
  // @ts-expect-error Unknown part.
  useBorderBeamPart({ part: "glow" }, "root");
  return null;
}
void CustomPart;
