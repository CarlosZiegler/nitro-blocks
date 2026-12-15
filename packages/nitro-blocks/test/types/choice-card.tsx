import { ChoiceCard, choiceCardPrimitive, type ChoiceCardProps } from "../../src/components/choice-card";

const styles = {
  item: ({ tokens, state }) => ({
    style: { background: state.disabled ? tokens.colors.surface : tokens.colors.background },
  }),
} satisfies ChoiceCardProps["styles"];

const api = choiceCardPrimitive.createApi();
api.current?.select("yearly");
api.current?.toggle("yearly");

<ChoiceCard.Root label="Plan" selection="single" variant="grid" size="lg" defaultValue={["yearly"]} api={api} styles={styles}>
  <ChoiceCard.Item value="yearly" title="Yearly" price="$96" compareAt="$144" badge="Save 20%" part="item" />
</ChoiceCard.Root>;

// @ts-expect-error Variants are list or grid.
<ChoiceCard.Root label="Plan" variant="stacked" />;
// @ts-expect-error Selection is single or multiple.
<ChoiceCard.Root label="Plan" selection="none" />;
// @ts-expect-error A card key is a string.
<ChoiceCard.Item value={1} title="Yearly" />;
// @ts-expect-error Parts belong to ChoiceCard.
<ChoiceCard.Item value="yearly" title="Yearly" part="editor" />;
