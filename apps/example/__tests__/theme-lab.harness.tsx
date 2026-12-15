import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { processColor, registerView } from "nitro-ui-renderer";
import { Card } from "nitro-blocks/card";
import { MaterialView } from "nitro-blocks/material";
import { textFieldPrimitive } from "nitro-blocks/text-field";
import { ThemeProvider, type Scheme } from "nitro-blocks/theme";
import { NativeChartView } from "../../../packages/nitro-blocks/src/native/chart/NativeChartView.nitro";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { NativeTextEditor } from "../../../packages/nitro-blocks/src/native/editing/NativeTextEditor.nitro";
import { NativePressScale } from "../../../packages/nitro-blocks/src/native/layout/NativePressScale.nitro";
import { ThemePreview } from "../src/screens/ThemeScreen";
import { themePresets, type ThemePreset } from "../src/theme-presets";

it("updates the Theme Lab's native palette, type and spring in place", async () => {
  const editors: NativeTextEditor[] = [];
  const charts: NativeChartView[] = [];
  const presses: NativePressScale[] = [];
  registerView("KitTextEditor", () => {
    const view = new NativeTextEditor();
    editors.push(view);
    return view;
  });
  registerView("KitChartView", () => {
    const view = new NativeChartView();
    charts.push(view);
    return view;
  });
  registerView("KitPressScale", () => {
    const view = new NativePressScale();
    presses.push(view);
    return view;
  });

  const field = textFieldPrimitive.createApi();
  const probe = new EditorProbe();
  const preview = (preset: ThemePreset, scheme: Scheme) => (
    <ThemeProvider theme={themePresets[preset]} scheme={scheme}>
      <MaterialView>
        <ThemePreview field={field} />
        <Card.Root label="Motion sample" onPress={() => undefined} />
      </MaterialView>
    </ThemeProvider>
  );

  try {
    const { rerender } = await render(preview("slate", "light"));
    await waitFor(() => expect(field.current?.focus()).toBe("accepted"));
    await waitFor(() => expect(probe.read().found).toBe(true));
    expect(probe.type("!")).toBe(true);
    const before = probe.read();
    const [editor] = editors;
    const [chart] = charts;
    const [press] = presses;

    await rerender(preview("fintech", "light"));
    const { light, dark } = themePresets.fintech;
    expect(editors).toEqual([editor]);
    expect(charts).toEqual([chart]);
    expect(presses).toEqual([press]);
    expect(editor?.fontAsset).toBe(light.fontFamilies?.body?.regular);
    expect(probe.read().fontSize).toBeGreaterThan(before.fontSize);
    const target = Platform.OS === "android" ? 48 : 44;
    await waitFor(() => expect(probe.read().height).toBeGreaterThanOrEqual(target - 0.5));
    expect(probe.read().text).toBe(before.text);
    expect(probe.read().caret).toBe(before.caret);
    expect(chart?.seriesColors[0]).toBe(processColor(light.chart.series[0]));
    expect(press?.pressInDuration).toBeCloseTo(light.motion.duration.pressIn);
    expect(press?.releaseDuration).toBeCloseTo(light.motion.spring.snappy.duration);
    expect(press?.releaseDampingRatio).toBeCloseTo(light.motion.spring.snappy.dampingRatio);

    await rerender(preview("fintech", "dark"));
    expect(chart?.seriesColors[0]).toBe(processColor(dark.chart.series[0]));
    await rerender(preview("slate", "dark"));
    expect(editor?.fontAsset).toBeUndefined();
    expect(probe.read().text).toBe(before.text);
    expect(probe.type("?")).toBe(true);
  } finally {
    registerView("KitTextEditor", () => new NativeTextEditor());
    registerView("KitChartView", () => new NativeChartView());
    registerView("KitPressScale", () => new NativePressScale());
  }
});
