import { GenerationLoader, generationLoaderPrimitive, useGenerationLoaderPart } from "../../src/components/generation-loader";

const api = generationLoaderPrimitive.createApi();
<GenerationLoader.Root label="Lake" busyLabel="Generating" status="complete" revealDuration={0.8} cellSize={10} api={api}>
  {null}
</GenerationLoader.Root>;

// @ts-expect-error A label is required.
<GenerationLoader.Root status="generating" />;
// @ts-expect-error Status is generating or complete.
<GenerationLoader.Root label="Lake" status="failed" />;

function CustomPart() {
  useGenerationLoaderPart({ part: "content" }, "root");
  return null;
}
void CustomPart;
