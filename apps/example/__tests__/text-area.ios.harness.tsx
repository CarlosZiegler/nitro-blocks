import { expect, it, render, waitFor } from "nitro-ui-harness";
import { TextArea, textAreaPrimitive } from "nitro-blocks/text-area";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("keeps a full native touch target for a compact one-row area", async () => {
  const probe = new EditorProbe();
  const api = textAreaPrimitive.createApi();
  await render(<TextArea.Root label="Small" size="sm" minRows={1} api={api} />);
  expect(api.current?.focus()).toBe("accepted");
  await waitFor(() => expect(probe.read().height).toBeGreaterThanOrEqual(44));
});

it("scales the placeholder and grows the mounted editor when Dynamic Type changes", async () => {
  const probe = new EditorProbe();
  await render(<TextArea.Root label="Notes" placeholder="What happened?" />);
  expect(probe.setTextSize("Notes", "UICTContentSizeCategoryL")).toBe(true);
  const before = probe.read();
  expect(before.height).toBeGreaterThan(0);
  expect(before.placeholderFontSize).toBe(before.fontSize);

  expect(probe.setTextSize("Notes", "UICTContentSizeCategoryAccessibilityXXXL")).toBe(true);
  await waitFor(() => expect(probe.read().fontSize).toBeGreaterThan(before.fontSize));
  expect(probe.read().placeholderFontSize).toBe(probe.read().fontSize);
  await waitFor(() => expect(probe.read().height).toBeGreaterThan(before.height));
});
