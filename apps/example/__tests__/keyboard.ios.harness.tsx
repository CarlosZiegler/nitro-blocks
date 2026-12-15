import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { TextField, textFieldPrimitive } from "nitro-blocks/text-field";
import { ThemeProvider } from "nitro-blocks/theme";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { keyboardCover } from "../src/shell/keyboard";

const keyboardHeight = 320;

it("scrolls a focused field above a docked keyboard", async () => {
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  await render(
    <ThemeProvider scheme="light">
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        {/* The page reserves room below its content, as DemoPage and Page do with the keyboard cover. */}
        <ScrollViewContent layout={{ paddingBottom: keyboardHeight + 200 }}>
          <View layout={{ height: 640 }} />
          <TextField.Root label="Last field" api={api} />
        </ScrollViewContent>
      </ScrollView>
    </ThemeProvider>,
  );
  await waitFor(() => expect(api.current?.focus()).toBe("accepted"));
  await waitFor(() => expect(probe.read().found).toBe(true));
  // The field starts where the keyboard will be.
  expect(probe.keyboardClearance(keyboardHeight)).toBeLessThan(0);

  expect(probe.showKeyboard(keyboardHeight)).toBe(true);
  await waitFor(() => expect(probe.keyboardClearance(keyboardHeight)).toBeGreaterThanOrEqual(15));
});

it("covers the safe area under a docked keyboard and nothing without one", () => {
  expect(keyboardCover(0, 34)).toBe(0);
  expect(keyboardCover(302, 34)).toBe(336);
  expect(keyboardCover(260, 0)).toBe(260);
});
