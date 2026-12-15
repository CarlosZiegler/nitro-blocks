import { cpSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

const reserved =
  /^(?:r|_headers|_redirects|registry\.json|markdown|search|feeds|llms\.txt|sitemap(?:-[\w-]+)?\.xml)$/i;

// Check the entire tree before copying even the first file. Never follow a link
// from either tree into a generated directory.
export function copyOverlay(source: string, destination: string) {
  function inspect(from: string, to: string) {
    const stat = lstatSync(from);
    if (
      (!stat.isDirectory() && !stat.isFile()) ||
      lstatSync(to, { throwIfNoEntry: false })?.isSymbolicLink()
    ) {
      throw new Error(`Unsafe overlay path: ${from}`);
    }
    if (!stat.isDirectory()) return;
    for (const name of readdirSync(from)) {
      if (reserved.test(name)) throw new Error(`Reserved overlay path: ${join(from, name)}`);
      inspect(join(from, name), join(to, name));
    }
  }
  if (!lstatSync(source, { throwIfNoEntry: false })) return;
  inspect(source, destination);
  cpSync(source, destination, { recursive: true });
}
