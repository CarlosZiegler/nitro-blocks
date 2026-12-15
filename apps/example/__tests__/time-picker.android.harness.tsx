import { useState } from "react";
import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { TimePicker, timePickerPrimitive, type CivilTime } from "nitro-blocks/time-picker";

it("keeps the Material time dialog open until the controlled value is accepted", async () => {
  const support = new ExampleSupport();
  const api = timePickerPrimitive.createApi();
  const requests: (CivilTime | null)[] = [];
  const confirmLabel = "Apply time";
  function Owner() {
    const [value, setValue] = useState<CivilTime | null>(null);
    return (
      <TimePicker.Root
        api={api} value={value}
        label="Start time" placeholder="Choose" confirmLabel={confirmLabel} cancelLabel="Cancel"
        onValueChange={(next, details) => {
          requests.push(next);
          if (requests.length === 1) details.preventDefault();
          if (requests.length === 3) setValue(next);
        }}
      />
    );
  }
  const mounted = await render(<Owner />);
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(support.hasNativeWindow(confirmLabel)).toBe(true));

  for (const attempt of [1, 2, 3]) {
    expect(support.dispatchNativeTouch(confirmLabel, "down", 0.5, 0.5)).toBe(true);
    expect(support.dispatchNativeTouch(confirmLabel, "up", 0.5, 0.5)).toBe(true);
    await waitFor(() => expect(requests).toHaveLength(attempt));
    if (attempt < 3) expect(support.hasNativeWindow(confirmLabel)).toBe(true);
  }
  expect(requests).toEqual([requests[0], requests[0], requests[0]]);
  await waitFor(() => expect(support.hasNativeWindow(confirmLabel)).toBe(false));
  await mounted.unmount();
});
