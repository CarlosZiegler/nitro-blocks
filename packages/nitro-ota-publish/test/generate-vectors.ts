import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { testKey, vectors } from "./cases.ts";

const root = dirname(fileURLToPath(import.meta.url));
const directory = join(root, "vectors");
mkdirSync(directory, { recursive: true });
mkdirSync(join(root, "fixtures"), { recursive: true });
writeFileSync(join(root, "fixtures", "test-key.json"), `${JSON.stringify(testKey, null, 2)}\n`);
for (const vector of vectors()) {
  writeFileSync(join(directory, `${vector.name}.json`), `${JSON.stringify(vector, null, 2)}\n`);
}
