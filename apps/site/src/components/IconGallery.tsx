import { useEffect, useState } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import gallery from "../../.generated/icons.json";
import { useLocale } from "../lib/locale";
import { useCopyFeedback } from "../lib/use-copy-feedback";

type Show = "all" | "both" | "ios";
const shows: { id: Show; label: string }[] = [
  { id: "all", label: "All names" },
  { id: "both", label: "iOS and Android" },
  { id: "ios", label: "iOS only" },
];
const sfSymbolsUrl = "https://developer.apple.com/sf-symbols/";

function CopyName({ name }: { name: string }) {
  const { t } = useLocale();
  const { copied, copy } = useCopyFeedback();
  return (
    <button
      type="button"
      className="icon-copy copy-button"
      aria-label={t("Copy {name}").replace("{name}", name)}
      data-copied={copied || undefined}
      onClick={() => copy(name)}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span className="icon-copy-status" aria-live="polite">
        {copied ? t("Copied") : ""}
      </span>
    </button>
  );
}

function Platforms({ android }: { android: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="icon-platforms">
      <li>
        <strong>iOS</strong> {t("System SF Symbol")}
      </li>
      <li className={android ? undefined : "icon-none"}>
        <strong>Android</strong> {t(android ? "Kit glyph" : "Nothing unless you pass fallback")}
      </li>
    </ul>
  );
}

export function IconGallery() {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("all");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setQuery(params.get("q") ?? "");
    const initial = params.get("show");
    if (initial === "both" || initial === "ios") setShow(initial);
  }, []);
  function remember(key: string, value: string) {
    const url = new URL(location.href);
    if (value && value !== "all") url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
  }
  const needle = query.trim().toLocaleLowerCase();
  const matches = (...names: string[]) =>
    !needle || names.some((name) => name.toLocaleLowerCase().includes(needle));
  const glyphs =
    show === "ios"
      ? []
      : gallery.glyphs.filter((g) =>
          matches(g.symbol, g.glyph, g.glyph.replaceAll("-", " "), ...g.aliases),
        );
  const iosOnly = show === "both" ? [] : gallery.iosOnly.filter((s) => matches(s.symbol));
  const count = glyphs.reduce((n, g) => n + 1 + g.aliases.length, 0) + iosOnly.length;
  return (
    <div className="icon-gallery">
      <div className="icon-tools">
        <input
          type="search"
          className="catalog-filter"
          aria-label={t("Filter icons")}
          placeholder={t("Filter icons")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            remember("q", e.target.value);
          }}
        />
        <div className="icon-show" role="group" aria-label={t("Show")}>
          {shows.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={show === option.id}
              onClick={() => {
                setShow(option.id);
                remember("show", option.id);
              }}
            >
              {t(option.label)}
            </button>
          ))}
        </div>
      </div>
      <p className="catalog-status" role="status" aria-live="polite">
        {count === 0
          ? t("No matching icon names")
          : t("Matching names: {count}").replace("{count}", String(count))}
      </p>
      {glyphs.length > 0 && (
        <section aria-labelledby="icons-both">
          <h3 id="icons-both">
            {t("Available on iOS and Android")} <span className="icon-count">{glyphs.length}</span>
          </h3>
          <p className="icon-lead">
            {t("iOS draws the system symbol. Android draws the kit glyph shown here.")}{" "}
            <a href={sfSymbolsUrl}>{t("Look up a name in Apple's SF Symbols app")}</a>
          </p>
          <ul className="icon-grid">
            {glyphs.map((g) => (
              <li key={g.glyph} className="icon-card" data-glyph={g.glyph}>
                <div className="icon-tile">
                  <span
                    className="icon-glyph"
                    title={t("Android glyph") + ": glyphs/" + g.glyph + ".svg"}
                    dangerouslySetInnerHTML={{ __html: g.svg }}
                  />
                  <CopyName name={g.symbol} />
                </div>
                <code className="icon-name">{g.symbol}</code>
                {g.aliases.length > 0 && (
                  <p className="icon-aliases">
                    {t("Also")}:{" "}
                    {g.aliases.map((alias, i) => (
                      <span key={alias}>
                        {i > 0 && ", "}
                        <code>{alias}</code>
                      </span>
                    ))}
                  </p>
                )}
                <Platforms android />
              </li>
            ))}
          </ul>
        </section>
      )}
      {iosOnly.length > 0 && (
        <section aria-labelledby="icons-ios">
          <h3 id="icons-ios">
            {t("iOS only")} <span className="icon-count">{iosOnly.length}</span>
          </h3>
          <div className="icon-warning" role="note">
            <TriangleAlert size={18} aria-hidden="true" />
            <p>
              {t(
                "These names appear in the kit's docs and example app but have no kit glyph. On Android, Icon renders nothing for them and takes no space. Pass a fallback image, or check hasIcon(symbol) first.",
              )}
            </p>
          </div>
          <ul className="icon-grid icon-grid-compact">
            {iosOnly.map((s) => (
              <li key={s.symbol} className="icon-card icon-card-ios" data-symbol={s.symbol}>
                <div className="icon-row">
                  <span className="icon-empty" aria-hidden="true" />
                  <code className="icon-name">{s.symbol}</code>
                  <CopyName name={s.symbol} />
                </div>
                <Platforms android={false} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
