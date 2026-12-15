"""Check static links, assets and fragments. Pass an old dist directory to check migration parity."""

import argparse
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

SITE = "https://nitroblocks.dev"
DIST = Path(__file__).resolve().parents[1] / "dist/client"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = set()
        self.references = []
        self.alternates = {}
        self.canonical = None
        self.language = None
        self.titles = 0
        self.feed(path.read_text())

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "html":
            self.language = values.get("lang")
        if tag == "h1":
            self.titles += 1
        if tag == "link" and values.get("rel") == "alternate" and "hreflang" in values:
            self.alternates[values.get("hreflang")] = values.get("href")
        if tag == "link" and values.get("rel") == "canonical":
            self.canonical = values.get("href")
        if values.get("id"):
            self.ids.add(values["id"])
        for attr in ("href", "src", "poster", "action"):
            if value := values.get(attr):
                self.references.append(value)
        if values.get("srcset") and "data:" not in values["srcset"]:
            self.references.extend(src.split()[0] for src in values["srcset"].split(",") if src.strip())
        if values.get("property") == "og:image":
            self.references.append(values["content"])


def site_path(path, root):
    return "/" + path.relative_to(root).as_posix().removesuffix("index.html")


def legacy_anchors(old):
    # Public document headings, category targets, coverage notes and landing sections.
    # Starlight dialog, tab and sidebar IDs belong to the retired UI.
    body = old.read_text()
    return set(re.findall(r'<(?:h[1-6]|main|li)\b[^>]*? id="([^"]+)"',body)) - {"starlight__on-this-page"}


def check(previous, public_urls):
    pages = {site_path(p, DIST): Page(p) for p in DIST.rglob("*.html")}
    redirects = dict(
        (source, target)
        for source, target, status in (
            line.split() for line in (DIST / "_redirects").read_text().splitlines()
        )
        if status == "301" and source.endswith("/")
    )
    failures = set()
    counts = Counter()

    def resolve(source, href):
        target = urlsplit(urljoin(SITE + source, href))
        if target.hostname != urlsplit(SITE).hostname or target.scheme not in ("http", "https"):
            return
        path = unquote(target.path)
        if path in redirects:
            destination = urlsplit(redirects[path])
            target = destination._replace(fragment=destination.fragment or target.fragment)
            path = target.path
        file = DIST / path.lstrip("/")
        if file.is_dir():
            file = file / "index.html"
        counts["references"] += 1
        if not file.is_file():
            failures.add(f"{source} -> {href} (missing file)")
        elif file.suffix == ".html" and target.fragment:
            if unquote(target.fragment) not in pages[site_path(file, DIST)].ids:
                failures.add(f"{source} -> {href} (missing anchor)")

    language_tags = {"en": "en", "pt-br": "pt-BR", "de": "de", "fr": "fr"}
    routes = set(json.loads((DIST.parents[1] / ".generated/paths.json").read_text()))
    if routes != {p for p in pages if not p.endswith("/404.html")}:
        failures.add("Static HTML inventory differs from the prerendered route list")
    for path, page in pages.items():
        lang = next((lang for lang in language_tags if path.startswith("/" + lang + "/")), "en")
        if page.language != language_tags[lang] or page.titles != 1:
            failures.add(f"{path}: missing language tag or page heading")
        if path in routes:
            unprefixed = path if lang == "en" else path.removeprefix("/" + lang)
            alternates = {
                tag: SITE + ("" if key == "en" else "/" + key) + unprefixed
                for key, tag in language_tags.items()
            }
            alternates["x-default"] = SITE + unprefixed
            if page.alternates != alternates or page.canonical != SITE + path:
                failures.add(f"{path}: incorrect canonical or language alternates")
            counts["canonical and hreflang sets"] += 1
        if path.endswith("/docs/installation/"):
            resolve(path, "#early-access")
            resolve(path, "#copy-a-family-into-your-app")
        if path.endswith("/docs/changelog/") and not any(
            href.endswith("/tree/main/apps/site/content/changelog/") for href in page.references
        ):
            failures.add(f"{path}: missing GitHub link to changelog entries")
        for href in page.references:
            resolve(path, href)
    for source in redirects:
        resolve(source, source)
    for css in DIST.rglob("*.css"):
        for _, href in re.findall(r"""url\(\s*(['"]?)([^)'"]+)\1\s*\)""", css.read_text()):
            resolve(site_path(css, DIST), href)
    for sitemap in DIST.glob("sitemap*.xml"):
        for loc in ElementTree.parse(sitemap).iterfind(".//{*}loc"):
            resolve(site_path(sitemap, DIST), loc.text)
    for feed in DIST.glob("feeds/*.xml"):
        for link in ElementTree.parse(feed).iterfind(".//{http://www.w3.org/2005/Atom}link"):
            resolve(site_path(feed, DIST), link.attrib["href"])
    if previous:
        for old in previous.rglob("*"):
            if not old.is_file():
                continue
            path = site_path(old, previous)
            resolve(path, path)
            counts["previous URLs"] += 1
            if old.suffix == ".html":
                for link in Page(old).references:
                    if urlsplit(link).fragment:
                        resolve(path, link)
                        counts["previous fragment links"] += 1
                for anchor in legacy_anchors(old):
                    resolve(path, "#" + anchor)
                    counts["previous anchors"] += 1
    if public_urls:
        for path in json.loads(public_urls.read_text())["paths"]:
            resolve(path, path)
            counts["production URLs"] += 1
    print(f"{len(pages)} HTML pages, {dict(counts)}, {len(failures)} broken targets.")
    if failures:
        raise SystemExit("\n".join(sorted(failures)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--previous-dist", type=Path)
    parser.add_argument("--public-urls", type=Path, help="Inventory of links from the public site")
    args = parser.parse_args()
    if not (DIST / "docs/installation/index.html").is_file():
        parser.error("Build the docs before checking links.")
    if args.previous_dist and not (args.previous_dist / "docs/installation/index.html").is_file():
        parser.error("The previous dist must contain the original build.")
    check(args.previous_dist, args.public_urls)
