// Prints a tour script as JSON plus its duration: bun tools/video/tour-json.ts <tour>
import { tours } from "../../apps/example/src/tour/scripts";
import { stepDuration } from "../../apps/example/src/tour/types";

const name = process.argv[2] ?? "";
const script = tours[name];
if (!script) {
  console.error(`unknown tour "${name}"; known: ${Object.keys(tours).join(", ")}`);
  process.exit(1);
}
const seconds = script.reduce((sum, step) => sum + stepDuration(step), 0);
console.log(JSON.stringify({ seconds, script }));
