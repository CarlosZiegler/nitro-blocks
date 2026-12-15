import { PersistentSheet, persistentSheetPrimitive, type PersistentSheetSnapPoint } from "../../src/components/persistent-sheet";

const labels = { label: "Places", handleLabel: "Grabber", detentLabels: ["Collapsed", "Full"], expandLabel: "Expand", collapseLabel: "Collapse" };

export const sheet = (
  <PersistentSheet.Root {...labels} snapPoints={[{ points: 96 }, 1]} defaultValue={0} onPositionChange={(position) => position.progress}>
    <PersistentSheet.Follow side="start">{null}</PersistentSheet.Follow>
    <PersistentSheet.Content>{null}</PersistentSheet.Content>
  </PersistentSheet.Root>
);
// @ts-expect-error Snap points are fractions or `{ points }`, not strings.
export const badPoint: PersistentSheetSnapPoint = "50%";
// @ts-expect-error A sheet needs a spoken name for every detent.
export const missingLabels = <PersistentSheet.Root label="Places" />;
// @ts-expect-error The value is a detent index.
export const badValue = <PersistentSheet.Root {...labels} value="full" />;
// @ts-expect-error Follow sits at the start or end side.
export const badSide = <PersistentSheet.Follow side="center">{null}</PersistentSheet.Follow>;
const api = persistentSheetPrimitive.createApi();
api.current?.snapTo(1, "agent");
// @ts-expect-error Detents are addressed by index.
api.current?.snapTo("full");
