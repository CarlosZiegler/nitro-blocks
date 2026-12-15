import { LiquidMetal, liquidMetalPrimitive, useLiquidMetalPart } from "../../src/components/liquid-metal";

const api = liquidMetalPrimitive.createApi();
<LiquidMetal.Root variant="border" borderWidth={2} radius={12} tint="#0054C6" strength={0.8} api={api}>
  {null}
</LiquidMetal.Root>;

// @ts-expect-error Variants are fill and border.
<LiquidMetal.Root variant="gold" />;
// @ts-expect-error Metal has no tone; use tint.
<LiquidMetal.Root tone="accent" />;

function CustomPart() {
  useLiquidMetalPart({ part: "root" }, "root");
  return null;
}
void CustomPart;
