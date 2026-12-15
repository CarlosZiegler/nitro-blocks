import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View } from "nitro-ui-renderer";
import type { NativeRadioGroup } from "../../../packages/nitro-blocks/src/native/selection/NativeRadioGroup.nitro";
import { CheckboxHost } from "../../../packages/nitro-blocks/src/native/selection/checkbox-host";
import { RadioGroupHost } from "../../../packages/nitro-blocks/src/native/selection/radio-group-host";
import { SegmentedControlHost } from "../../../packages/nitro-blocks/src/native/selection/segmented-control-host";
import { SliderHost } from "../../../packages/nitro-blocks/src/native/selection/slider-host";
import { SwitchHost } from "../../../packages/nitro-blocks/src/native/selection/switch-host";

const ignore = () => {};
const ink = 0x171717ff;

it("lays out native controls with intrinsic tap targets in a non-stretching column", async () => {
  const hosts: { getFrame(): { width: number; height: number } }[] = [];
  const capture = (view: (typeof hosts)[number] | null) => {
    if (view) hosts.push(view);
  };
  await render(
    <View layout={{ alignItems: "flex-start" }}>
      <CheckboxHost
        label="Checkbox"
        symbolSize={23}
        disabled={false}
        onChange={ignore}
        ref={capture}
      />
      <SwitchHost label="Switch" disabled={false} onChange={ignore} ref={capture} />
      <SegmentedControlHost
        label="View"
        disabled={false}
        segments={[
          {
            key: "list",
            label: "List",
            disabled: false,
            iosSymbol: undefined,
            androidDrawable: undefined,
            iconColor: undefined,
            iconSize: undefined,
          },
          {
            key: "grid",
            label: "Grid",
            disabled: false,
            iosSymbol: undefined,
            androidDrawable: undefined,
            iconColor: undefined,
            iconSize: undefined,
          },
        ]}
        textColor={ink}
        selectedColor={0xffffffff}
        fontSize={15}
        onSelect={ignore}
        ref={capture}
      />
      <SliderHost
        label="Volume"
        disabled={false}
        activeColor="#171717"
        inactiveColor="#aaaaaa"
        onStart={ignore}
        onChange={ignore}
        onEnd={ignore}
        onAdjust={ignore}
        ref={capture}
      />
    </View>,
  );
  await waitFor(() => {
    expect(hosts).toHaveLength(4);
    expect(hosts.map((host) => host.getFrame().width >= 44)).toEqual([true, true, true, true]);
    expect(hosts.map((host) => host.getFrame().height >= 44)).toEqual([true, true, true, true]);
  });
});

it("measures RadioGroup at natural width and grows a narrow row for wrapped text", async () => {
  const options = [
    {
      key: "summary",
      label: "Receive a summary of all project activity at the end of the week",
      disabled: false,
      textColor: ink,
      indicatorColor: ink,
      fontSize: 16,
      targetSize: 48,
      background: undefined,
      borderColor: undefined,
      borderWidth: undefined,
      cornerRadius: undefined,
      opacity: undefined,
    },
  ];
  let narrow: NativeRadioGroup | null = null;
  let wide: NativeRadioGroup | null = null;
  await render(
    <View layout={{ alignItems: "flex-start" }}>
      <RadioGroupHost
        label="Delivery"
        disabled={false}
        horizontal
        options={options}
        onSelect={ignore}
        ref={(view) => {
          wide = view;
        }}
      />
      <RadioGroupHost
        label="Delivery"
        disabled={false}
        horizontal={false}
        layout={{ width: 108 }}
        options={options}
        onSelect={ignore}
        ref={(view) => {
          narrow = view;
        }}
      />
    </View>,
  );
  await waitFor(() => {
    expect(wide?.getFrame().width).toBeGreaterThan(108);
    expect(narrow?.getFrame().height).toBeGreaterThan(wide?.getFrame().height ?? 0);
  });
});
