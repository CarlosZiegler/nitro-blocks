import { useState } from "react";
import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { TimePicker, civilTime, timePickerPrimitive, type CivilTime } from "nitro-blocks/time-picker";

it("keeps the UIKit time picker open until the controlled value is accepted", async () => {
  const support = new ExampleSupport();
  const api = timePickerPrimitive.createApi();
  const selected = civilTime("09:15");
  const requests: (CivilTime | null)[] = [];
  function Owner() {
    const [value, setValue] = useState<CivilTime | null>(null);
    return (
      <TimePicker.Root
        api={api} value={value}
        label="Start time" placeholder="Choose" confirmLabel="Apply time" cancelLabel="Cancel"
        locale="en-US" hourCycle="h23" minuteInterval={15}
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
  expect(await api.current?.setTime(selected)).toBe("accepted");
  await waitFor(() => expect(support.presentedControllerName()).toBe("PickerPresentation"));

  expect(await api.current?.confirm("user")).toBe("refused");
  expect(requests).toEqual([selected]);
  expect(support.presentedControllerName()).toBe("PickerPresentation");

  expect(await api.current?.confirm("user")).toBe("refused");
  expect(requests).toEqual([selected, selected]);
  expect(support.presentedControllerName()).toBe("PickerPresentation");

  expect(await api.current?.confirm("user")).toBe("accepted");
  expect(requests).toEqual([selected, selected, selected]);
  await waitFor(() => expect(support.presentedControllerName()).toBeUndefined());
  await mounted.unmount();
});
