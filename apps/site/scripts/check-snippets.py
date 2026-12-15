"""Compile documentation examples in isolation using the workspace SDK and its TypeScript config.

Run after the static docs build to include rendered examples and generated import lines.
"""

import json
import re
import subprocess
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[3]
KIT_NAME = json.loads((ROOT / "packages/registry/distribution.json").read_text())["packageName"]
KIT = ROOT / "packages" / KIT_NAME
DIST = ROOT / "apps/site/dist/client"
FENCE = re.compile(r"^```([^\n]*)\n(.*?)^```", re.MULTILINE | re.DOTALL)


class PublishedSamples(HTMLParser):
    def __init__(self):
        super().__init__()
        self.samples = []
        self.demo_lines = None
        self.excerpts = []
        self.language = None
        self.fragments = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "pre":
            self.language = attrs.get("data-language")
            self.demo_lines = attrs.get("data-demo-lines")
            self.fragments = []
        copied = attrs.get("data-copy", "")
        if copied.startswith("import ") and "\n" not in copied:
            self.samples.append(("ts", copied))
        elif copied.startswith(("pnpm ", "bun ")):
            self.samples.append(("bash", copied))

    def handle_data(self, data):
        if self.language:
            self.fragments.append(data)

    def handle_endtag(self, tag):
        if tag == "pre" and self.language:
            code = "".join(self.fragments)
            if self.demo_lines:
                self.excerpts.append((self.demo_lines, code))
            else:
                self.samples.append((self.language, code))
            self.language = None


def collect():
    sources = [ROOT / "README.md", KIT / "README.md", *sorted((KIT / "src/components").glob("*/README.md")),
               *sorted((ROOT / "apps/site/.generated/docs").rglob("*.mdx"))]
    for path in sources:
        for index, (lang, code) in enumerate(FENCE.findall(path.read_text()), 1):
            yield path, index, lang, code

    if not (DIST / "docs/installation/index.html").is_file():
        raise SystemExit("Build the docs before checking the rendered examples.")
    for path in sorted(DIST.rglob("*.html")):
        parser = PublishedSamples()
        parser.feed(path.read_text())
        if parser.excerpts:
            raise ValueError(f"{path}: published an excerpt from the internal example app")
        for index, (lang, code) in enumerate(parser.samples, 1):
            yield path, index, lang, code


def check():
    counts = Counter()
    seen = set()
    # Native renderer declarations must use the kit's React types rather than
    # picking up the site's version from pnpm's hoisted dependencies.
    react_types = KIT / "node_modules/@types/react"
    module_paths = {
        "react": [str(react_types / "index.d.ts")],
        "react/*": [str(react_types / "*")],
    }
    with TemporaryDirectory(prefix=".doc-examples-", dir=ROOT / "apps/site") as temp:
        scratch = Path(temp)
        # Resolve the example app's installed packages through their real subpath exports.
        modules = scratch / "node_modules"
        modules.mkdir()
        (scratch / "kit-src").symlink_to(KIT / "src", target_is_directory=True)
        (modules / KIT_NAME).symlink_to(KIT, target_is_directory=True)
        for dep in (KIT / "node_modules").iterdir():
            if not dep.name.startswith("."):
                (modules / dep.name).symlink_to(dep.resolve(),target_is_directory=True)
        for name in ("nitro-blocks-observe", "nitro-blocks-ota-ui", "nitro-ui-navigation"):
            (modules / name).symlink_to(ROOT / "apps/example/node_modules" / name, target_is_directory=True)
        for path, index, lang, code in collect():
            code = code.strip()
            key = (lang, code)
            if key in seen:
                continue
            seen.add(key)
            source = f"{path.relative_to(ROOT)} block {index}"
            lang, _, meta = lang.partition(" ")
            if lang in ("ts", "tsx", "js", "jsx"):
                counts["TypeScript/JSX"] += 1
                suffix = "tsx" if lang.endswith("x") else "ts"
                filename = f"sample-{counts['TypeScript/JSX']:03}.{suffix}"
                if meta.startswith("module="):
                    module_paths[meta.removeprefix("module=")] = ["./" + filename]
                (scratch / filename).write_text(f"// {source}\n" + code.replace('"../src/', '"./kit-src/') + "\nexport {};\n")
            elif lang in ("swift", "kotlin"):
                counts["native source"] += 1
            elif lang == "json":
                json.loads(code)
                counts["JSON"] += 1
            elif lang in ("sh", "bash", "shell"):
                subprocess.run(["bash", "-n"], input=code, text=True, check=True)
                counts["shell"] += 1
            else:
                raise ValueError(f"{source}: unknown fence language {lang!r}")

        (scratch / "tsconfig.json").write_text(json.dumps({
            "extends": str(KIT / "tsconfig.json"), "compilerOptions": {"types": ["bun"], "paths": module_paths},
            "include": ["*.ts", "*.tsx"],
        }))
        result = subprocess.run(["pnpm", "exec", "tsc", "-p", str(scratch), "--pretty", "false"],
                                cwd=ROOT / "apps/site", text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        if result.returncode:
            for diagnostic in result.stdout.splitlines():
                match = re.search(r"(sample-\d+\.tsx?)", diagnostic)
                if match:
                    print((scratch / match[1]).read_text().splitlines()[0])
                print(diagnostic)
            raise SystemExit(result.returncode)
    print(f"Checked {counts['TypeScript/JSX']} distinct TypeScript/JSX blocks, "
          f"{counts['JSON']} JSON blocks and {counts['shell']} shell blocks. "
          f"Found {counts['native source']} native source blocks for platform builds.")


if __name__ == "__main__":
    check()
