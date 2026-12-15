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

function withOverlay(check: (source: string, dest: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "overlay-"));
  const source = join(root, "compat");
  const dest = join(root, "public");
  try {
    mkdirSync(source);
    mkdirSync(dest);
    check(source, dest);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function write(root: string, path: string, content = "legacy") {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

const script = "_astro/site.DiXhqTGm.js";

test("refresh only legacy assets even when compat disappears", () => {
  withOverlay((source, dest) => {
    const paths = [
      script,
      "_astro/index.BavXuKLk.css",
      "_astro/inter-latin-wght-normal.Dx4kXJAl.woff2",
      "pagefind/pagefind.js",
      "pagefind/pagefind-ui.css",
      "pagefind/pagefind-entry.json",
      "pagefind/wasm.en.pagefind",
      "pagefind/pagefind.en_26c515768a.pf_meta",
      "pagefind/fragment/en_c756682.pf_fragment",
      "pagefind/index/en_106d952.pf_index",
    ];
    write(dest, "r/button.json", "registry");
    for (const path of paths) write(source, path);
    copyOverlay(source, dest);
    for (const path of paths) assert.equal(readFileSync(join(dest, path), "utf8"), "legacy");
    rmSync(join(source, script));
    write(source, "pagefind/pagefind.js", "updated");
    copyOverlay(source, dest);
    assert(!existsSync(join(dest, script)));
    assert.equal(readFileSync(join(dest, "pagefind/pagefind.js"), "utf8"), "updated");
    rmSync(source, { recursive: true });
    copyOverlay(source, dest);
    for (const dir of ["_astro", "pagefind"]) assert(!existsSync(join(dest, dir)));
    assert.equal(readFileSync(join(dest, "r/button.json"), "utf8"), "registry");
  });
});

test("reject the entire overlay before cleanup or copy on unexpected paths", () => {
  withOverlay((source, dest) => {
    write(dest, "pagefind/pagefind.js", "previous");
    for (const path of [
      "r/button.json",
      "R/item",
      "_headers",
      "_redirects",
      "registry.json",
      "markdown/doc.md",
      "docs/index.html",
      "assets/site.DiXhqTGm.js",
      "index.html",
      "_Astro/site.DiXhqTGm.js",
      "_astro/site.DiXhqTGm.html",
      "_astro/nested/site.DiXhqTGm.js",
      "pagefind/other.json",
      "pagefind/index/pagefind.js",
      "pagefind/fragment/en_c756682.pf_index",
    ]) {
      write(source, "pagefind/pagefind.js");
      write(source, path);
      assert.throws(() => copyOverlay(source, dest), /Unexpected overlay/, path);
      assert.equal(readFileSync(join(dest, "pagefind/pagefind.js"), "utf8"), "previous");
      rmSync(join(source, path.split("/")[0]), { recursive: true });
    }
  });
});

test("never follow links in either tree, including cleanup without compat", () => {
  withOverlay((source, dest) => {
    write(dest, "r/button.json", "registry");
    for (const dir of [source, dest]) {
      const link = join(dir, script);
      write(source, script);
      mkdirSync(dirname(link), { recursive: true });
      if (dir === source) rmSync(link);
      symlinkSync(join(dest, "r/button.json"), link);
      assert.throws(() => copyOverlay(source, dest), /Unsafe overlay/);
      rmSync(link);
    }
    rmSync(source, { recursive: true });
    symlinkSync(dest, source);
    assert.throws(() => copyOverlay(source, dest), /Unsafe overlay/);
    assert.throws(() => copyOverlay(join(dest, "missing"), source), /Unsafe overlay/);
    assert.equal(readFileSync(join(dest, "r/button.json"), "utf8"), "registry");
  });
});
