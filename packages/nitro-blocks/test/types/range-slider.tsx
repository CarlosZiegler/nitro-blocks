import {
  RangeSlider,
  rangeSliderPrimitive,
  type RangeSliderProps,
} from "../../src/components/range-slider";

const styles = {
  histogram: ({ tokens, state }) => ({
    text: { color: state.isMaxOpenEnded ? tokens.colors.accent : tokens.colors.success },
  }),
} satisfies RangeSliderProps["styles"];

const api = rangeSliderPrimitive.createApi();
api.current?.setRange([100, 900], "api");
api.current?.setMin(120, "api");
api.current?.setMax(1400, "api");
api.current?.incrementMin("api");
api.current?.decrementMin("api");
api.current?.incrementMax("api");
api.current?.decrementMax("api");
api.current?.reset("api");

<RangeSlider.Root
  label="Price range"
  min={0}
  max={1400}
  step={20}
  minDistance={60}
  defaultValue={[120, 1400]}
  openEndedMax
  histogram={[2, 8, 16, 24, 18, 10, 4]}
  showFields
  variant="stepped"
  size="md"
  api={api}
  styles={styles}
>
  <RangeSlider.Label />
  <RangeSlider.Value />
  <RangeSlider.Track>
    <RangeSlider.Histogram part="histogram" />
    <RangeSlider.Thumb part="thumb" />
  </RangeSlider.Track>
  <RangeSlider.Fields>
    <RangeSlider.MinField part="minField" />
    <RangeSlider.MaxField part="maxField" />
  </RangeSlider.Fields>
</RangeSlider.Root>;

// @ts-expect-error Value must be a two-number tuple.
<RangeSlider.Root label="Price" value={50} />;
// @ts-expect-error Size must be sm | md | lg.
<RangeSlider.Root label="Price" size="xl" />;
// @ts-expect-error Part must belong to RangeSlider.
<RangeSlider.Thumb part="indicator" />;
// @ts-expect-error setRange requires a [number, number] tuple.
api.current?.setRange([100]);
