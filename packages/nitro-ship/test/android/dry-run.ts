import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { androidProvider } from "../../src/android/index.ts";
import { testContext } from "./fixture.ts";

const operation = process.argv[2];
if ((operation !== "build" && operation !== "submit") || process.argv[3] !== "--dry-run") {
  throw new Error("Run this example plan with build --dry-run or submit --dry-run.");
}
const root = fileURLToPath(new URL("../../../../apps/example", import.meta.url));
const { ctx, plan, android } = testContext(root, "/tmp/nitro-ship-android-dry-run", true);
ctx.profile = { distribution: "store" };
const buildNumber = operation === "build" ? await androidProvider.nextBuildNumber(ctx) : "1";
const result =
  operation === "build"
    ? await androidProvider.build(ctx, { buildNumber })
    : await androidProvider.submit(ctx, {
        platform: "android",
        version: ctx.config.app.version,
        buildNumber,
        artifactPath: join(
          root,
          "build",
          "nitro-ship",
          `${android.applicationId}-${buildNumber}.aab`,
        ),
      });
console.log(plan.join("\n"));
console.log(JSON.stringify(result));
