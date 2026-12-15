import { Stepper, stepperPrimitive, type StepperProps } from "../../src/components/stepper";

const styles = {
  value: ({ tokens, state }) => ({
    text: { color: state.canIncrement ? tokens.colors.accent : tokens.colors.muted },
  }),
} satisfies StepperProps["styles"];

const api = stepperPrimitive.createApi();
api.current?.setValue(4);
api.current?.increment("api");
api.current?.decrement("api");

<Stepper.Root
  label="Guests"
  min={1}
  max={10}
  step={1}
  wraps
  variant="outlined"
  size="lg"
  defaultValue={2}
  api={api}
  styles={styles}
>
  <Stepper.Label />
  <Stepper.Value part="value" />
  <Stepper.Control />
</Stepper.Root>;

// @ts-expect-error Stepper values must be numbers.
<Stepper.Root label="Guests" value="2" />;
// @ts-expect-error Stepper variants are default | outlined.
<Stepper.Root label="Guests" variant="solid" />;
// @ts-expect-error Stepper sizes are sm | md | lg.
<Stepper.Root label="Guests" size="xl" />;
// @ts-expect-error Stepper parts are specific to Stepper.
<Stepper.Control part="thumb" />;
// @ts-expect-error Controller setValue expects a number.
api.current?.setValue("4");
