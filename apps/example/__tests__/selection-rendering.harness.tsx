import { Platform } from "nitro-ui-core";
import { expect, it, render } from "nitro-ui-harness";
import { View, processColor, registerView } from "nitro-ui-renderer";
import { isValidElement } from "react";
import { Checkbox } from "nitro-blocks/checkbox";
import { RadioGroup } from "nitro-blocks/radio-group";
import { Semantics } from "nitro-blocks/semantics";
import { Slider } from "nitro-blocks/slider";
import { Switch } from "nitro-blocks/switch";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { mixSelectionColors } from "../../../packages/nitro-blocks/src/native/selection/color";
import { NativeRadioGroup } from "../../../packages/nitro-blocks/src/native/selection/NativeRadioGroup.nitro";
import { NativeSwitch } from "../../../packages/nitro-blocks/src/native/selection/NativeSwitch.nitro";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

it("keeps compound captions out of the accessibility tree and dims disabled captions", async () => {
  const snippets = new Map<string, NativeSemanticsView>();
  registerView("KitSemantics", ({ children }) => {
    const native = new NativeSemanticsView();
    if (
      isValidElement<{ children: unknown }>(children) &&
      typeof children.props.children === "string"
    ) {
      snippets.set(children.props.children, native);
    }
    return native;
  });

  try {
    await render(
      <View>
        <Checkbox.Root label="Archive" hint="Include older items">
          <Checkbox.Control />
          <Checkbox.Label />
          <Checkbox.Hint />
        </Checkbox.Root>
        <Switch.Root label="Notifications" hint="Get project updates" disabled>
          <Switch.Label />
          <Switch.Hint />
          <Switch.Control />
        </Switch.Root>
        <Slider.Root label="Volume" value={40} disabled>
          <Slider.Label />
          <Slider.Value />
          <Slider.Track />
        </Slider.Root>
      </View>,
    );
    for (const text of [
      "Archive",
      "Include older items",
      "Notifications",
      "Get project updates",
      "Volume",
      "40",
    ]) {
      expect(snippets.get(text)?.accessibilityHidden).toBe(true);
    }
    expect(snippets.get("Archive")?.onActivate).toBeDefined();
    for (const text of ["Notifications", "Get project updates", "Volume", "40"]) {
      expect(snippets.get(text)?.opacity).toBeCloseTo(defaultTokens.light.opacity.disabled);
    }
  } finally {
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});

it("passes a midtone track and a dark thumb for the dark tonal Switch", async () => {
  const switches: NativeSwitch[] = [];
  registerView("KitSwitch", () => {
    const native = new NativeSwitch();
    switches.push(native);
    return native;
  });

  try {
    await render(
      <ThemeProvider scheme="dark">
        <Switch.Root label="Background sync" variant="tonal" defaultValue />
      </ThemeProvider>,
    );
    const { colors } = defaultTokens.dark;
    expect(switches[0]?.activeColor).toBe(
      mixSelectionColors(colors.accentForeground, colors.accent, 0.45),
    );
    expect(switches[0]?.thumbColor).toBe(processColor(colors.accentForeground));
    if (Platform.OS === "android") {
      expect(switches[0]?.inactiveColor).toBe(processColor(colors.default));
    } else {
      expect(switches[0]?.inactiveColor).toBeUndefined();
    }
  } finally {
    registerView("KitSwitch", () => new NativeSwitch());
  }
});

it("preserves native RadioGroup item paint, compound hints, and custom sibling semantics", async () => {
  const groups: NativeRadioGroup[] = [];
  const custom: NativeSemanticsView[] = [];
  registerView("KitRadioGroup", () => {
    const native = new NativeRadioGroup();
    groups.push(native);
    return native;
  });
  registerView("KitSemantics", ({ label }) => {
    const native = new NativeSemanticsView();
    if (label === "More about delivery") custom.push(native);
    return native;
  });

  try {
    await render(
      <RadioGroup.Root
        label="Delivery"
        styles={{
          item: () => ({
            layout: { borderWidth: 2 },
            style: { background: "#aabbcc", borderColor: "#223344", cornerRadius: 9, opacity: 0.8 },
          }),
        }}
      >
        <RadioGroup.Hint>Choose a schedule</RadioGroup.Hint>
        <RadioGroup.Item value="daily" label="Daily" />
        <Semantics role="button" label="More about delivery" />
      </RadioGroup.Root>,
    );
    expect(groups[0]?.hint).toBe("Choose a schedule");
    expect(groups[0]?.options[0]).toMatchObject({
      background: processColor("#aabbcc"),
      borderColor: processColor("#223344"),
      borderWidth: 2,
      cornerRadius: 9,
      opacity: 0.8,
    });
    const sibling = custom[0];
    if (!sibling) throw new Error("Missing custom accessible child");
    expect(sibling.accessibilityHidden).toBe(false);
    expect(sibling.parent?.layoutNodePtr).toBe(groups[0]?.parent?.layoutNodePtr);
  } finally {
    registerView("KitRadioGroup", () => new NativeRadioGroup());
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});
