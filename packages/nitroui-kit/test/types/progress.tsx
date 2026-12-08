import {
  Progress,
  progressPrimitive,
  useProgressPart,
  type ProgressProps,
} from "../../src/components/progress";

const api = progressPrimitive.createApi();

const customStyles = {
  track: ({ tokens, size }) => ({
    layout: { height: size === "lg" ? 12 : 6 },
    style: { background: tokens.colors.surface },
  }),
  indicator: ({ tokens, variant, state }) => ({
    style: { background: variant === "bar" && state.complete ? tokens.colors.accent : tokens.colors.foreground },
  }),
} satisfies ProgressProps["styles"];

<Progress.Root label="Uploading" variant="bar" size="md" value={45} api={api} styles={customStyles}>
  <Progress.Label />
  <Progress.Track>
    <Progress.Indicator />
  </Progress.Track>
  <Progress.Value />
</Progress.Root>;

// @ts-expect-error Progress supports bar and spinner variants only.
<Progress.Root label="Uploading" variant="ring" />;

// @ts-expect-error Progress supports sm, md and lg sizes only.
<Progress.Root label="Uploading" size="xl" />;

// @ts-expect-error Progress intents are accent, success, warning and danger.
<Progress.Root label="Uploading" intent="info" />;

// @ts-expect-error Styles keys must be valid Progress parts.
<Progress.Root label="Uploading" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useProgressPart({ part: "indicator" }, "indicator");
  // @ts-expect-error Another family's part cannot attach to Progress.
  useProgressPart({ part: "editor" }, "indicator");
}
