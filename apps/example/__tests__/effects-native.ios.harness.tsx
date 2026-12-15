import { expect, it, render } from "nitro-ui-harness";
import { createRef } from "react";
import { registerView } from "nitro-ui-renderer";
import { GenerationLoader } from "nitro-blocks/generation-loader";
import { ThemeProvider } from "nitro-blocks/theme";
import { VoiceGlow } from "nitro-blocks/voice-glow";
import { EffectHost } from "../../../packages/nitro-blocks/src/native/effects/effect-view";
import { NativeEffectView } from "../../../packages/nitro-blocks/src/native/effects/NativeEffectView.nitro";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";
import { waitForFrames } from "./effects-support";

it("renders after invalid RGBA numbers reach the native bridge", async () => {
  const host = createRef<NativeEffectView>();
  const mounted = await render(
    <EffectHost
      ref={host}
      effect="orb"
      colors={["#FF0000"]}
      animated
      layout={{ width: 64, height: 64 }}
    />,
  );
  try {
    const before = await waitForFrames("orb");
    const view = host.current;
    if (!view) throw new Error("Missing native effect host");
    view.colors = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_VALUE];
    view.afterUpdate();
    await waitForFrames("orb", before.frames + 2);
  } finally {
    await mounted.unmount();
  }
});

it("clips the native GPU surfaces at a 16-point radius", async () => {
  let frame: NativeSemanticsView | undefined;
  const effects: NativeEffectView[] = [];
  registerView("KitSemantics", () => (frame = new NativeSemanticsView()));
  registerView("KitEffectView", () => {
    const host = new NativeEffectView();
    effects.push(host);
    return host;
  });
  const mounted = await render(
    <ThemeProvider scheme="light">
      <GenerationLoader.Root label="Lake" radius={16} layout={{ width: 100, height: 100 }} />
      <VoiceGlow.Root level={1} radius={16} layout={{ width: 100, height: 100 }} />
    </ThemeProvider>,
  );
  try {
    await waitForFrames("generation");
    await waitForFrames("voiceGlow");
    const glow = effects.find((host) => host.effect === "voiceGlow");
    expect(frame?.cornerRadius).toBe(16);
    expect(frame?.clipsToBounds).toBe(true);
    expect(glow?.cornerRadius).toBe(16);
    expect(glow?.clipsToBounds).toBe(true);
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
    registerView("KitEffectView", () => new NativeEffectView());
  }
});
