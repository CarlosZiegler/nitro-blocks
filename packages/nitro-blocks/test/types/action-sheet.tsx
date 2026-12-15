import { ActionSheet, actionSheetPrimitive, type ActionSheetAction } from "../../src/components/action-sheet";

export const sheet = <ActionSheet.Root label="More" title="Draft" actions={[]} />;
// @ts-expect-error UIKit controls the presentation size.
export const badSize = <ActionSheet.Root label="More" title="Draft" actions={[]} size="lg" />;
// @ts-expect-error Only parts from ActionSheet can be attached.
export const badPart = <ActionSheet.Trigger part="item" />;
// @ts-expect-error ActionSheet roles are default, destructive and cancel.
export const badRole: ActionSheetAction = { id: "save", label: "Save", role: "primary", onPress() {} };
const api = actionSheetPrimitive.createApi();
// @ts-expect-error Action IDs are strings.
api.current?.press(42);
