import { Chip, chipPrimitive, useChipPart, type ChipProps } from "../../src/components/chip";

const customStyles = {
  label: ({ tokens, variant, size, state }) => ({
    layout: { padding: size === "sm" ? tokens.spacing.sm : tokens.spacing.md },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { color: variant === "soft" ? tokens.colors.accentSoftForeground : tokens.colors.foreground },
  }),
} satisfies ChipProps["styles"];

const api = chipPrimitive.createApi();
api.current?.toggle("api");
api.current?.remove("api");

<Chip.Root
  label="Unread"
  variant="soft"
  color="accent"
  size="lg"
  icon="envelope.badge"
  selected
  onToggle={() => {}}
  api={api}
  styles={customStyles}
>
  <Chip.Leading />
  <Chip.Label part="label">Unread</Chip.Label>
</Chip.Root>;

<Chip.Root
  label="Design"
  variant="secondary"
  removable
  removeConfirm={() => ({ message: "Remove Design?", approveLabel: "Remove", cancelLabel: "Keep" })}
  onRemove={() => {}}
  removeSlot={<Chip.Remove>Remove Design</Chip.Remove>}
>
  <Chip.Label>Design</Chip.Label>
</Chip.Root>;

// @ts-expect-error removeConfirm requires a full Confirmation.
<Chip.Root label="Design" removable removeConfirm="Remove Design?" />;

// @ts-expect-error Both localized button labels are required.
<Chip.Root label="Design" removeConfirm={() => ({ message: "Remove Design?" })} />;

// @ts-expect-error Chip variants are primary | secondary | tertiary | soft.
<Chip.Root label="Unread" variant="outline" />;
// @ts-expect-error Chip colors are semantic intents.
<Chip.Root label="Unread" color="purple" />;
// @ts-expect-error Chip sizes are sm | md | lg.
<Chip.Root label="Unread" size="xl" />;
// @ts-expect-error Custom parts must belong to this family.
<Chip.Label part="wrong">Unread</Chip.Label>;
// @ts-expect-error Styles use the same named parts.
<Chip.Root label="Unread" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useChipPart({ part: "remove" }, "label");
  // @ts-expect-error Another family's part cannot attach.
  useChipPart({ part: "editor" }, "label");
}
