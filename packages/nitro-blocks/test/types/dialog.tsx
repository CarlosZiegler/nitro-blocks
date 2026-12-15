import { Dialog, dialogPrimitive } from "../../src/components/dialog";

export const customDialog = (
  <Dialog.Root label="Edit" title="Edit draft" cancelLabel="Cancel" variant="custom" size="bounded">
    <Dialog.Trigger part="trigger" />
    <Dialog.Content>
      <Dialog.Title part="title" />
      <Dialog.Cancel />
    </Dialog.Content>
  </Dialog.Root>
);

// @ts-expect-error The native dialog has no generic editor part.
export const unknownDialogPart = <Dialog.Title part="editor" />;

const api = dialogPrimitive.createApi();
// @ts-expect-error Dialog action IDs are strings.
api.current?.press(1);
// @ts-expect-error Dialog exposes custom, alert and confirm variants.
export const invalidDialogVariant = <Dialog.Root label="Edit" title="Draft" cancelLabel="Close" variant="sheet" />;
// @ts-expect-error Dialog size is system or bounded.
export const invalidDialogSize = <Dialog.Root label="Edit" title="Draft" cancelLabel="Close" size="lg" />;
