"""Audit localized source against the English documents and checked-in catalogs."""
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / ".generated/docs"
LABELS = ROOT / "src/i18n"
CODE = re.compile(r"(?<!`)(`+)(.+?)\1(?!`)")
FENCES = re.compile(r"^```[^\n]*\n[\s\S]*?^```\s*$", re.M)
HREF = re.compile(r"\]\(([^ )]+)\)")
HEADINGS = re.compile(r"^#{2,6} .*? \[#([^\]]+)\]$", re.M)
MARKERS = re.compile(r"<unk>|&lt;unk>|⁇|<end_of_turn>|\bZX\d+Z\b|\{status\.", re.I)
BRANDS = re.compile(r"heroui native|gluestack-ui|expo ui", re.I)
UNEXPANDED_MDX = re.compile(
    r"^[ \t]*</?(?:Catalog|IconGallery|AppearancePreview|GlassComparison|DemoSample|OtaDiagram|InfraDiagram|BehaviorTable"
    r"|CloudScreenshot|CloudScreenshotGallery|Diagram|Figure|LinkCard|PlatformBadges|Callout|CardGrid|CompareTable|FileTree|Steps)[\s>/]",
    re.M,
)


def references(text, lang):
    return Counter(
        re.sub(r"^/" + lang + r"(?=/(?:docs/|#))", "", link)
        if link != f"/feeds/changelog-{lang}.xml" else "/feeds/changelog-en.xml"
        for link in HREF.findall(text)
    )


def code_spans(text):
    return Counter(match[1] for match in CODE.findall(text))


def keys(value, prefix=""):
    if isinstance(value, dict):
        return {key for field, child in value.items() for key in keys(child, prefix + "/" + field)}
    if isinstance(value, list):
        return {key for i, child in enumerate(value) for key in keys(child, prefix + "/" + str(i))}
    return {prefix}


errors = []
english = {file.relative_to(DOCS / "en"): file.read_text() for file in (DOCS / "en").rglob("*.mdx")}
base_keys = keys(json.loads((LABELS / "landing.en.json").read_text()))
privacy = (LABELS / "privacy.en.json").read_text()
privacy_keys = keys(json.loads(privacy))
terms = json.loads((ROOT / ".generated/terms.json").read_text())
ui = json.loads((LABELS / "editorial.json").read_text())
literal_names = {"iOS", "Android", "MaterialGroup", "MaterialView", "ThemeProvider", "Liquid Glass."}


def needs_catalog(text):
    if text in literal_names or text.startswith("✓"):
        return False
    if re.fullmatch(r"\[[^]]+\]\(/docs/components/[^)]+\) — .+", text):
        return False
    if re.fullmatch(r"\[Partial\]\(#[^)]+\).*", text):
        return False
    without_code = CODE.sub("", text)
    return bool(re.search(r"[a-zA-Z]{2}", without_code))


for lang in ["pt-br", "de", "fr"]:
    dictionary = json.loads((ROOT / "content/translations" / (lang+".json")).read_text()) | ui[lang]
    for term in terms:
        if needs_catalog(term) and term not in dictionary:
            errors.append(f"{lang}: missing translation for {term}")
    assert base_keys == keys(json.loads((LABELS / f"landing.{lang}.json").read_text())), lang
    policy = (LABELS / f"privacy.{lang}.json").read_text()
    if privacy_keys != keys(json.loads(policy)):
        errors.append(f"{lang}: privacy policy structure differs from English")
    for label, before, after in [
        ("links", references(privacy, "en"), references(policy, lang)),
        ("inline identifiers", code_spans(privacy), code_spans(policy)),
    ]:
        if before != after:
            errors.append(f"{lang}: privacy policy {label} missing {dict(before-after)}, extra {dict(after-before)}")
    assert set(english) == {file.relative_to(DOCS / lang) for file in (DOCS / lang).rglob("*.mdx")}, lang
    for path, en in english.items():
        doc = (DOCS / lang / path).read_text()
        if path.name != "coverage.mdx" and BRANDS.search(doc):
            errors.append(f"{lang}/{path}: comparison name outside coverage")
        if MARKERS.search(doc):
            errors.append(f"{lang}/{path}: invalid translation marker")
        if FENCES.findall(en) != FENCES.findall(doc):
            errors.append(f"{lang}/{path}: source example differs from English")
        if HEADINGS.findall(en) != HEADINGS.findall(doc):
            errors.append(f"{lang}/{path}: heading anchors differ")
        src, local = FENCES.sub("", en), FENCES.sub("", doc)
        for label, before, after in [
            ("links", references(src, "en"), references(local, lang)),
            ("inline identifiers", code_spans(src), code_spans(local)),
        ]:
            if before != after:
                errors.append(f"{lang}/{path}: {label} missing {dict(before-after)}, extra {dict(after-before)}")
for lang in ["en", "pt-br", "de", "fr"]:
    for path in english:
        exported = (ROOT / "public/markdown" / lang / path.with_suffix(".md")).read_text()
        if UNEXPANDED_MDX.search(FENCES.sub("", exported)):
            errors.append(f"{lang}/{path}: unexpanded MDX in public Markdown")
print(f"{len(english)} source documents × 3 translations. {len(errors)} mismatches.")
if errors:
    raise SystemExit("\n".join(errors))
