import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "bun:test";
import { copyOverlay } from "./overlay";

test("reject the entire overlay on reserved paths or symlinks", () => {
  const root = mkdtempSync(join(tmpdir(), "overlay-"));
  const source = join(root, "compat");
  const dest = join(root, "public");
  try {
    mkdirSync(dest);
    copyOverlay(source, dest);
    mkdirSync(source);
    writeFileSync(join(source, "asset.svg"), "legacy");
    for (const path of [
      "r/button.json",
      "R/item",
      "_headers",
      "_redirects",
      "registry.json",
      "markdown/doc.md",
    ]) {
      const file = join(source, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, "");
      assert.throws(() => copyOverlay(source, dest), /Reserved overlay/);
      assert(!existsSync(join(dest, "asset.svg")));
      rmSync(join(source, path.split("/")[0]), { recursive: true });
    }
    for (const dir of [source, dest]) {
      const link = join(dir, "asset.svg");
      if (dir === source) rmSync(link);
      symlinkSync("r/button.json", link);
      assert.throws(() => copyOverlay(source, dest), /Unsafe overlay/);
      rmSync(link);
      writeFileSync(join(source, "asset.svg"), "legacy");
    }
    copyOverlay(source, dest);
    assert.equal(readFileSync(join(dest, "asset.svg"), "utf8"), "legacy");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
