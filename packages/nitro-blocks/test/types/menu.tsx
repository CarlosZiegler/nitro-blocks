import { Menu, menuPrimitive, type MenuSubmenu } from "../../src/components/menu";

export const menu = (
  <Menu.Root label="More" name="Draft actions" cancelLabel="Cancel" groups={[]} />
);

export const unnamedContext = (
  // @ts-expect-error A contextual trigger requires its own accessible label.
  <Menu.Root
    label="More"
    name="Draft actions"
    cancelLabel="Cancel"
    groups={[]}
    variant="long-press"
  />
);

const api = menuPrimitive.createApi();
// @ts-expect-error Menu action IDs are strings.
api.current?.press(1);
// @ts-expect-error Submenus cannot have a checkmark.
export const invalidBranch: MenuSubmenu = { id: "sort", label: "Sort", items: [], selected: true };
// @ts-expect-error Menu has no sheet part.
export const invalidMenuPart = <Menu.Trigger part="sheet" />;
