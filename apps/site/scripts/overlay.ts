import { copyFileSync, lstatSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

// Only these two ignored public directories belong to the legacy site.
const roots = ["_astro", "pagefind"];
const directories = new Set([...roots, "pagefind/fragment", "pagefind/index"]);
const allowedFiles = [
  /^_astro\/[\w-]+(?:\.[\w-]+)*\.[\w-]{8}\.(?:css|js|woff2)$/,
  /^pagefind\/pagefind(?:-(?:component-|modular-)?ui)?\.(?:css|js)$/,
  /^pagefind\/pagefind-(?:highlight|worker)\.js$/,
  /^pagefind\/pagefind-entry\.json$/,
  /^pagefind\/pagefind\.en_[a-f0-9]{10}\.pf_meta$/,
  /^pagefind\/wasm\.(?:en|unknown)\.pagefind$/,
  /^pagefind\/fragment\/en_[a-f0-9]{7}\.pf_fragment$/,
  /^pagefind\/index\/en_[a-f0-9]{7}\.pf_index$/,
];

export function copyOverlay(source: string, destination: string) {
  const files: string[] = [];
  function inspect(directory: string) {
    for (const entry of readdirSync(join(source, directory), { withFileTypes: true })) {
      const path = directory ? `${directory}/${entry.name}` : entry.name;
      const target = lstatSync(join(destination, path), { throwIfNoEntry: false });
      if (entry.isSymbolicLink() || target?.isSymbolicLink()) {
        throw new Error(`Unsafe overlay path: ${path}`);
      }
      if (entry.isDirectory() && directories.has(path)) inspect(path);
      else if (entry.isFile() && allowedFiles.some((pattern) => pattern.test(path)))
        files.push(path);
      else throw new Error(`Unexpected overlay path: ${path}`);
    }
  }

  // Validate the entire input before changing public, including on a refresh.
  const input = lstatSync(source, { throwIfNoEntry: false });
  const output = lstatSync(destination, { throwIfNoEntry: false });
  if ((input && !input.isDirectory()) || (output && !output.isDirectory())) {
    throw new Error("Unsafe overlay root");
  }
  if (input) inspect("");
  for (const root of roots) rmSync(join(destination, root), { recursive: true, force: true });
  for (const path of files) {
    const target = join(destination, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(source, path), target);
  }
}
