"""Verify the deployed asset contract with a local Wrangler preview."""

import argparse
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
SITE = "https://nitroblocks.dev"
LANGUAGES = ["en", "pt-br", "de", "fr"]


def check(base, previous, public_urls):
    def fetch(path, headers=None, method="GET"):
        try:
            return urlopen(Request(base + path, headers=headers or {}, method=method), timeout=20)
        except HTTPError as error:
            return error

    with fetch("/robots.txt") as robots:
        assert f"Sitemap: {SITE}/sitemap.xml" in robots.read().decode().splitlines()
    videos = json.load(fetch("/videos/manifest.json"))
    for name, length in videos.items():
        path = "/videos/" + name
        source = (PUBLIC / "videos" / name).read_bytes()
        assert len(source) == length
        for request_range, start, end in [
            ("0-63", 0, 63), ("73-95", 73, 95), ("-16", length - 16, length - 1),
            (str(length - 12) + "-", length - 12, length - 1),
        ]:
            with fetch(path, {"Range": "bytes=" + request_range}) as response:
                assert response.status == 206 and response.headers["Accept-Ranges"] == "bytes", path
                assert response.headers["Content-Range"] == f"bytes {start}-{end}/{length}", path
                assert int(response.headers["Content-Length"]) == end - start + 1, path
                assert response.read() == source[start:end + 1], path
        with fetch(path, {"Range": f"bytes={length}-"}) as response:
            assert response.status == 416 and response.headers["Content-Range"] == f"bytes */{length}", path
        with fetch(path, method="HEAD") as response:
            assert response.status == 200 and not response.read()
    files = []
    for group in ("r", "shots"):
        for file in (PUBLIC / group).glob("*"):
            if file.is_file():
                with fetch("/" + group + "/" + file.name) as response:
                    assert response.status == 200 and response.read() == file.read_bytes(), file
                    if group == "r" and file.suffix == ".json":
                        assert response.headers.get_content_type() == "application/json", file
                        assert response.headers.get("Access-Control-Allow-Origin") == "*", file
                files.append(file)
    routes = json.loads((ROOT / ".generated/paths.json").read_text())
    for lang in LANGUAGES:
        prefix = "" if lang == "en" else "/" + lang
        feed_path = f"/feeds/changelog-{lang}.xml"
        with fetch(feed_path) as feed:
            assert feed.status == 200 and feed.headers.get_content_type() == "application/atom+xml", feed_path
            assert ElementTree.parse(feed).getroot().tag == "{http://www.w3.org/2005/Atom}feed", feed_path
        with fetch("/sitemap-" + lang + ".xml") as sitemap:
            urls = [entry.text for entry in ElementTree.parse(sitemap).iterfind(".//{*}loc")]
            expected = [r for r in routes if (r.startswith(prefix + "/") if prefix else not r.startswith(("/de/", "/pt-br/", "/fr/")))]
            assert set(urls) == {SITE + r for r in expected}
        with fetch(prefix + "/docs/components/switch") as response:
            assert response.geturl().endswith("/docs/components/switch/") and response.status == 200
        with fetch(prefix + "/docs/missing-test-page/") as response:
            assert response.status == 404 and f'<html lang="{lang}"'.encode() in response.read().lower(), lang
    with fetch("/feeds/missing-test-page/") as response:
        assert response.status == 404 and response.headers.get_content_type() == "text/html"
    paths = set(routes)
    if previous:
        paths.update("/" + p.relative_to(previous).as_posix().removesuffix("index.html") for p in previous.rglob("*") if p.is_file())
    if public_urls:
        paths.update(json.loads(public_urls.read_text())["paths"])
    for path in sorted(paths):
        with fetch(path, method="HEAD") as response:
            assert response.status == 200 and not response.read(), path
    print(f"{len(paths)} unique page and compatibility URLs resolved over HTTP.")
    print(f"{len(videos)} videos passed 206 prefix, interior, suffix and open-ended range checks, 416 and HEAD.")
    registry_count = sum(file.suffix == ".json" for file in files)
    capture_count = sum(file.suffix in (".webp", ".png") for file in files)
    print(f"{registry_count} registry JSON files and {capture_count} captures matched the source files byte for byte ({len(files)} files including directory markers).")
    print("Four Atom feeds, four sitemaps, redirects and localized 404s passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", nargs="?", default="http://127.0.0.1:8737")
    parser.add_argument("--previous-dist", type=Path)
    parser.add_argument("--public-urls", type=Path)
    args = parser.parse_args()
    check(args.base.rstrip("/"), args.previous_dist, args.public_urls)
