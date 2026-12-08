import {
  SegmentedControl,
  segmentedControlPrimitive,
  type SegmentedControlProps,
} from "../../src/components/segmented-control";

const styles = {
  segment: ({ tokens, state }) => ({
    style: { background: state.disabled ? tokens.colors.surface : tokens.colors.overlay },
  }),
} satisfies SegmentedControlProps["styles"];

const api = segmentedControlPrimitive.createApi();
api.current?.select("first");

<SegmentedControl.Root
  label="Layout"
  defaultValue="first"
  size="lg"
  variant="mixed"
  glass
  api={api}
  styles={styles}
>
  <SegmentedControl.Segment value="first" label="First" part="segment" />
</SegmentedControl.Root>;

// @ts-expect-error Variants are specific to SegmentedControl.
<SegmentedControl.Root label="Layout" variant="outline" />;
// @ts-expect-error Native parts are specific to SegmentedControl.
<SegmentedControl.Segment label="First" value="first" part="editor" />;
// @ts-expect-error An option requires a string key.
<SegmentedControl.Segment label="First" value={1} />;
// @ts-expect-error Sizes are sm | md | lg.
<SegmentedControl.Root label="Layout" size="xl" />;
// @ts-expect-error Controller select expects a string key.
api.current?.select(123);
