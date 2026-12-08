import { Slider, sliderPrimitive, type SliderProps } from "../../src/components/slider";

const styles = {
  thumb: ({ tokens, state }) => ({
    text: { color: state.disabled ? tokens.colors.muted : tokens.colors.accent },
  }),
} satisfies SliderProps["styles"];

const api = sliderPrimitive.createApi();
api.current?.setValue(50);
api.current?.increment("api");
api.current?.decrement("api");

<Slider.Root label="Volume" defaultValue={30} variant="stepped" step={5} size="sm" api={api} styles={styles}>
  <Slider.Label />
  <Slider.Track>
    <Slider.Thumb part="thumb" />
  </Slider.Track>
  <Slider.Value />
</Slider.Root>;

// @ts-expect-error A range value must be numeric.
<Slider.Root label="Volume" value="30" />;
// @ts-expect-error The native thumb must use a Slider part.
<Slider.Thumb part="indicator" />;
// @ts-expect-error Slider sizes are sm | md | lg.
<Slider.Root label="Volume" size="xl" />;
// @ts-expect-error Controller setValue requires a number.
api.current?.setValue("50");
