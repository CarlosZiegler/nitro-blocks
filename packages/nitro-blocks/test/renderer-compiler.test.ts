import { expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { compileForRenderTest } from "./compiled-renderer";

// The kit must mount in both bundler modes used by the ecosystem:
//   - With React Compiler on (what `nitro-ui-bundler` does by default for app bundles).
//   - With React Compiler off (what hand-rolled test harnesses and some third-party bundlers do).
// A regression that only shows up when React Compiler rewrites a family's hooks is caught here
// without needing a simulator, so the external-app smoke script can stay as a slow last check.
for (const reactCompiler of [true, false]) {
  const kit = await compileForRenderTest<{
    Button: typeof import("../src/components/button").Button;
    TextField: typeof import("../src/components/text-field").TextField;
    ListGroup: typeof import("../src/components/list-row").ListGroup;
    LineChart: typeof import("../src/components/line-chart").LineChart;
    Switch: typeof import("../src/components/switch").Switch;
    ThemeProvider: typeof import("../src/theme").ThemeProvider;
  }>(
    `
    export { Button } from "../src/components/button";
    export { TextField } from "../src/components/text-field";
    export { ListGroup } from "../src/components/list-row";
    export { LineChart } from "../src/components/line-chart";
    export { Switch } from "../src/components/switch";
    export { ThemeProvider } from "../src/theme";
  `,
    { reactCompiler },
  );
  const { Button, TextField, ListGroup, LineChart, Switch, ThemeProvider } = kit.components;
  const cases: Record<string, () => ReactElement> = {
    button: () => createElement(Button.Root, { label: "Save", onPress() {} }),
    textField: () => createElement(TextField.Root, { label: "Email" }),
    listGroup: () =>
      createElement(
        ListGroup.Root,
        { header: "Network" },
        createElement(ListGroup.Item, { itemKey: "wifi", label: "Wi-Fi", onPress() {} }),
      ),
    lineChart: () =>
      createElement(LineChart.Root, {
        label: "Visitors",
        summary: "Visitors rose from 1,200 to 3,400.",
        categories: ["Jan", "Feb"],
        series: [{ key: "v", label: "V", values: [1, 2] }],
      }),
  };
  for (const [name, make] of Object.entries(cases)) {
    test(`${name} mounts with reactCompiler=${reactCompiler}`, () => {
      kit.render(createElement(ThemeProvider, { scheme: "light" }, make()));
      kit.render(null);
    });
  }
  test(`the installation Switch mounts on with reactCompiler=${reactCompiler}`, () => {
    const control = createElement(
      Switch.Root,
      { label: "Notifications", defaultValue: true },
      createElement(Switch.Label),
      createElement(Switch.Control),
    );
    try {
      kit.render(createElement(ThemeProvider, { scheme: "light" }, control));
      expect(kit.nativeProps("KitSwitch", "Notifications")).toBeDefined();
      expect(kit.nativeValue("KitSwitch")).toBe(true);
    } finally {
      kit.render(null);
    }
  });
}
