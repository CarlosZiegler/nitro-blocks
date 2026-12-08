import { Gauge, gaugePrimitive, useGaugePart, type GaugeProps } from "../../src/components/gauge";

const api = gaugePrimitive.createApi();

const customStyles = {
  ring: ({ tokens, variant }) => ({
    style: { borderColor: tokens.colors[variant], background: tokens.colors.default },
  }),
  value: ({ tokens, size }) => ({
    text: { color: tokens.colors.foreground, fontSize: size === "lg" ? 28 : 17 },
  }),
} satisfies GaugeProps["styles"];

<Gauge.Root label="Storage" value={64} intent="accent" size="lg" api={api} styles={customStyles}>
  <Gauge.Value />
  <Gauge.Label />
</Gauge.Root>;

// @ts-expect-error Gauge intents are accent, success, warning and danger.
<Gauge.Root label="Storage" intent="info" />;

// @ts-expect-error Gauge supports sm, md and lg sizes only.
<Gauge.Root label="Storage" size="xl" />;

// @ts-expect-error Styles keys must be valid Gauge parts.
<Gauge.Root label="Storage" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useGaugePart({ part: "value" }, "value");
  // @ts-expect-error Another family's part cannot attach to Gauge.
  useGaugePart({ part: "editor" }, "value");
}
