import { RadioGroup, radioGroupPrimitive, type RadioGroupProps } from "../../src/components/radio-group";

const styles = {
  item: ({ tokens, state }) => ({
    style: { background: state.disabled ? tokens.colors.surface : tokens.colors.overlay },
  }),
} satisfies RadioGroupProps["styles"];

const api = radioGroupPrimitive.createApi();
api.current?.select("first");

<RadioGroup.Root label="Delivery" defaultValue="first" size="lg" variant="inline" api={api} styles={styles}>
  <RadioGroup.Item value="first" label="First" part="item" />
</RadioGroup.Root>;

// @ts-expect-error Variants are specific to RadioGroup.
<RadioGroup.Root label="Delivery" variant="outline" />;
// @ts-expect-error Native parts are specific to RadioGroup.
<RadioGroup.Item label="First" value="first" part="editor" />;
// @ts-expect-error An option requires a string key.
<RadioGroup.Item label="First" value={1} />;
// @ts-expect-error Sizes are sm | md | lg.
<RadioGroup.Root label="Delivery" size="xl" />;
// @ts-expect-error Controller select expects a string key.
api.current?.select(123);
