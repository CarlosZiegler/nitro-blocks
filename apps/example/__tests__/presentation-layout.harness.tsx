import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { DatePicker } from "nitro-blocks/date-picker";
import { Dialog } from "nitro-blocks/dialog";
import { Menu } from "nitro-blocks/menu";
import { Select } from "nitro-blocks/select";

for (const [family, trigger] of [
  [
    "Select",
    <Select.Root
      label="Priority"
      placeholder="Choose a priority"
      cancelLabel="Cancel"
      doneLabel="Done"
      items={[]}
      variant="compact"
    >
      <Select.Trigger />
    </Select.Root>,
  ],
  [
    "Menu",
    <Menu.Root label="Draft actions" name="Draft actions" cancelLabel="Cancel" groups={[]} />,
  ],
  [
    "DatePicker",
    <DatePicker.Root
      label="Due date"
      placeholder="Choose a due date"
      cancelLabel="Cancel"
      confirmLabel="Done"
    >
      <DatePicker.Trigger />
    </DatePicker.Root>,
  ],
] as const) {
  it(`${family} measures its trigger in a compact row`, async () => {
    let wrapper: ViewRef | null = null;
    await render(
      <View layout={{ flexDirection: "row" }}>
        <View
          ref={(view) => {
            wrapper = view;
          }}
        >
          {trigger}
        </View>
      </View>,
    );
    await waitFor(() => expect(wrapper?.getFrame().width).toBeGreaterThan(100));
  });
}

it("sizes a custom dialog to the viewport when mounted in a narrow row", async () => {
  let card: ViewRef | null = null;
  await render(
    <View layout={{ width: 80 }}>
      <Dialog.Root
        label="Edit"
        title="Edit draft"
        cancelLabel="Cancel"
        variant="custom"
        defaultValue
      >
        <Dialog.Content>
          <View
            ref={(view) => {
              card = view;
            }}
            layout={{ height: 40 }}
          />
        </Dialog.Content>
      </Dialog.Root>
    </View>,
  );
  await waitFor(() => expect(card?.getFrame().width).toBeGreaterThan(200));
});
