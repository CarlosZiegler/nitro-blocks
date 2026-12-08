import { Chip } from "../../src/components/chip";
import {
  TagGroup,
  tagGroupPrimitive,
  type TagGroupProps,
} from "../../src/components/tag-group";

const styles = {
  list: ({ tokens, state }) => ({
    layout: { gap: state.disabled ? tokens.spacing.xs : tokens.spacing.sm },
  }),
} satisfies TagGroupProps["styles"];

const api = tagGroupPrimitive.createApi();
api.current?.select("ios", "api");
api.current?.toggle("ios", "api");
api.current?.remove("ios", "api");

<TagGroup.Root
  label="Topics"
  selectionMode="multiple"
  variant="soft"
  color="accent"
  size="sm"
  defaultValue={["ios"]}
  disabledKeys={["web"]}
  removeConfirm={(item) => ({
    message: `Remove ${item.label}?`,
    approveLabel: "Remove",
    cancelLabel: "Keep",
  })}
  onRemove={() => {}}
  api={api}
  styles={styles}
>
  <TagGroup.Label />
  <TagGroup.List part="list">
    <TagGroup.Tag value="ios" label="iOS" icon="apple.logo" removeSlot={<Chip.Remove />}>
      <Chip.Leading />
      <Chip.Label />
    </TagGroup.Tag>
    <TagGroup.Tag value="web" label="Web" />
  </TagGroup.List>
  <TagGroup.Hint />
</TagGroup.Root>;

// @ts-expect-error removeConfirm must be a full Confirmation or an item callback returning one.
<TagGroup.Root label="Topics" removeConfirm="Remove Topics?" />;

// @ts-expect-error Item callbacks must return a full Confirmation.
<TagGroup.Root label="Topics" removeConfirm={(item) => `Remove ${item.label}?`} />;

// @ts-expect-error Selection modes are none | single | multiple.
<TagGroup.Root label="Topics" selectionMode="all" />;
// @ts-expect-error Value must be an array of string keys.
<TagGroup.Root label="Topics" value="ios" />;
// @ts-expect-error Variants match Chip variants.
<TagGroup.Root label="Topics" variant="outline" />;
// @ts-expect-error Sizes are sm | md | lg.
<TagGroup.Root label="Topics" size="xl" />;
// @ts-expect-error Parts belong to TagGroup.
<TagGroup.List part="thumb" />;
// @ts-expect-error Controller toggle expects a string key.
api.current?.toggle(123);
