import { DatePicker, civilDate, datePickerPrimitive } from "../../src/components/date-picker";

const api = datePickerPrimitive.createApi();
export const trigger = <DatePicker.Trigger part="trigger" />;
api.current?.setDate(civilDate("2026-03-08"));

// @ts-expect-error A raw string has not been validated as a civil date.
api.current?.setDate("2026-03-08");

// @ts-expect-error Date Picker only supports compact and regular sizing.
export const invalidDateSize = <DatePicker.Root label="Date" placeholder="Choose" confirmLabel="Done" cancelLabel="Cancel" size="xl" />;
// @ts-expect-error Date Picker does not have a hint part.
export const invalidDatePart = <DatePicker.Trigger part="hint" />;
