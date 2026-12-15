import { Hydrate } from "@tanstack/react-start";
import { never, visible } from "@tanstack/react-start/hydration";
import { useEffect, useState, type CSSProperties } from "react";
import { FernwayShowcase } from "./FernwayShowcase";
import { useLocale } from "../lib/locale";
import { groupedCatalog, catalog } from "../data/catalog";
import { darkColors, lightColors } from "../data/tokens";
import { frameworkUrl, kitRepositoryUrl, uiSdkUrl } from "../lib/site";
import { sample } from "../lib/samples";
import { Header, Footer, GitHubIcon } from "./Navigation";
import { CodeSample } from "./CodeSample";
import { AppShowcase } from "./AppShowcase";
import { ShipSection } from "./ShipSection";
import { InfrastructureSection } from "./InfrastructureSection";
import { CloudSection } from "./CloudSection";

function Arrow() {
  return (
    <svg
      className="link-arrow"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M4 12h15m-6-6 6 6-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const materialSizes = "(max-width: 490px) calc(85vw - 36px), (max-width: 760px) 384px, (max-width: 1280px) 36vw, 450px";

function MaterialStudy() {
  const {
    landing: { hero: words },
  } = useLocale();
  const [chosen, setChosen] = useState<string>();
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-transparency: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const material = chosen ?? (reduced ? "opaque" : "glass");
  return (
    <figure className="material-study">
      <div className="material-object">
        <picture>
          {!chosen && (
            <source
              media="(prefers-reduced-transparency: reduce)"
              sizes={materialSizes}
              srcSet="/landing/opaque-small.webp 600w, /landing/opaque-medium.webp 900w, /landing/opaque.webp 1200w"
            />
          )}
          <img
            src={`/landing/${material}.webp`}
            srcSet={`/landing/${material}-small.webp 600w, /landing/${material}-medium.webp 900w, /landing/${material}.webp 1200w`}
            sizes={materialSizes}
            width="1200"
            height="980"
            fetchPriority="high"
            alt={words.art}
          />
        </picture>
      </div>
      <figcaption className="study-controls">
        <span>{words.study}</span>
        <fieldset className="segmented" data-material-picker>
          <legend className="visually-hidden">{words.material}</legend>
          {(["glass", "opaque"] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="material"
                value={value}
                checked={material === value}
                onChange={() => setChosen(value)}
              />
              <span>{words[value]}</span>
            </label>
          ))}
        </fieldset>
      </figcaption>
    </figure>
  );
}

function Gallery() {
  const {
    landing: { gallery },
    url,
  } = useLocale();
  const crops = {
    "glass-surface": { file: "toolbar", width: 685, height: 358 },
    gauge: { file: "gauge", width: 415, height: 250 },
    "color-picker": { file: "color-picker", width: 685, height: 280 },
  };
  return (
    <section className="gallery band" aria-labelledby="gallery-title">
      <div className="wrap">
        <div className="section-top">
          <div>
            <h2 id="gallery-title">{gallery.title}</h2>
            <p>{gallery.intro}</p>
          </div>
        </div>
        <ul className="specimens">
          {gallery.specimens.map(({ slug, name, mode, alt }) => {
            const { file, width, height } = crops[slug as keyof typeof crops];
            return (
              <li key={slug}>
                <a
                  className={`specimen specimen-${file}`}
                  href={url("/docs/components/" + slug + "/")}
                >
                  <figure>
                    <div className="specimen-image">
                      {(["light", "dark"] as const).map((scheme) => (
                        <img
                          key={scheme}
                          className={`specimen-${scheme}`}
                          src={`/landing/${file}${scheme === "dark" ? "-dark" : ""}.webp`}
                          width={width}
                          height={height}
                          loading="lazy"
                          decoding="async"
                          alt={alt}
                        />
                      ))}
                    </div>
                    <figcaption>
                      <span className="specimen-caption">
                        <strong>{name}</strong>
                        <span>{mode}</span>
                      </span>
                      <Arrow />
                    </figcaption>
                  </figure>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Palette() {
  const {
    landing: { palette },
    url,
  } = useLocale();
  const tokens = ["background", "surface", "foreground", "accent", "accentSoft"] as const;
  return (
    <section className="palette-section band" aria-labelledby="palette-title">
      <div className="wrap">
        <div className="section-top">
          <div>
            <h2 id="palette-title">{palette.title}</h2>
            <p>{palette.intro}</p>
          </div>
          <a className="text-link" href={url("/docs/theming/")}>
            {palette.link} <Arrow />
          </a>
        </div>
        <div className="color-sheet" role="group" aria-label={palette.caption}>
          {[
            { name: palette.light, colors: lightColors },
            { name: palette.dark, colors: darkColors },
          ].map(({ name, colors }) => (
            <div
              key={name}
              className="color-row"
              style={
                {
                  "--row-bg": colors.surfaceSecondary,
                  "--row-ink": colors.foreground,
                } as CSSProperties
              }
            >
              <strong>{name}</strong>
              <dl>
                {tokens.map((token) => (
                  <div key={token} className="color-sample">
                    <dt>
                      <code>{token}</code>
                    </dt>
                    <dd>
                      <span
                        className="paint"
                        style={{ "--paint": colors[token] } as CSSProperties}
                      ></span>
                      <code>{colors[token]}</code>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Credit() {
  const {
    landing: { credit },
  } = useLocale();
  const [before, after] = credit.text.split("{name}");
  return (
    <section className="credit-section" aria-labelledby="credit-title">
      <div className="wrap credit">
        <h2 id="credit-title">{credit.title}</h2>
        <p>
          {before}
          <a href={uiSdkUrl} target="_blank" rel="noopener noreferrer">
            {credit.name}
          </a>
          {after}
        </p>
      </div>
    </section>
  );
}

export function Landing() {
  const {
    landing: { hero, why, code, coverage, start },
    url,
    t,
  } = useLocale();
  const mechanisms = [
    { title: why.host, body: why.hostText, label: why.hostLink, href: "/docs/platform-support/" },
    { title: why.glass, body: why.glassText, label: why.glassLink, href: "/docs/liquid-glass/" },
    { title: why.model, body: why.modelText, label: why.modelLink, href: "/docs/controllers/" },
  ];

  return (
    <div className="marketing">
      <Header />
      <main id="main" className="landing" tabIndex={-1}>
        <section className="hero wrap" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">
              {hero.firstLine}
              <br />
              <span>{hero.secondLine}</span>
            </h1>
            <p>{hero.intro.replace("{count}", String(catalog.length))}</p>
            <div className="actions">
              <a className="action" href={url("/docs/installation/")}>
                {hero.start} <Arrow />
              </a>
              <a className="action action-secondary" href="https://testflight.apple.com/join/dD1K2Zys">
                {hero.testflight}
              </a>
              <a className="action action-secondary" href={url("/docs/components/")}>
                {hero.components}
              </a>
              <a className="action action-secondary" href={kitRepositoryUrl}>
                <GitHubIcon /> {t("View source on GitHub")}
              </a>
            </div>
            <a className="text-link hero-comparison" href={url("/docs/nitroui-vs-react-native/")}>
              {hero.comparison} <Arrow />
            </a>
          </div>
          <MaterialStudy />
        </section>

        <Hydrate when={visible({ rootMargin: "120px" })}>
          <AppShowcase />
        </Hydrate>

        <Hydrate when={never()} fallback={<Gallery />}>
          <Gallery />
        </Hydrate>

        <section className="coverage-section band" aria-labelledby="coverage-title">
          <div className="wrap split-block">
            <div>
              <h2 id="coverage-title">
                <span className="family-count">{catalog.length}</span> {coverage.title}
              </h2>
              <p className="body-copy">{coverage.intro}</p>
              <a className="text-link" href={url("/docs/components/")}>
                {coverage.link} <Arrow />
              </a>
            </div>
            <ul className="category-index">
              {groupedCatalog.map((group) => (
                <li key={group.id}>
                  <a href={url(`/docs/components/#${group.id}`)}>
                    <span>{t(group.title)}</span>
                    <small>{group.entries.length}</small>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="wrap band mechanism" aria-labelledby="why-title">
          <h2 id="why-title">{why.title}</h2>
          <dl className="mechanisms">
            {mechanisms.map(({ title, body, label, href }) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>
                  <p>{body}</p>
                  <a className="text-link" href={url(href)}>
                    {label} <Arrow />
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="model-section" aria-labelledby="code-title">
          <div className="wrap split-block">
            <div className="model-text">
              <h2 id="code-title">{code.title}</h2>
              <p className="body-copy">{code.text}</p>
              <p className="body-copy">{code.agent}</p>
              <a className="text-link" href={url("/docs/agent-api/")}>
                {code.link} <Arrow />
              </a>
            </div>
            <figure className="code-example">
              <figcaption>
                <code>{code.file}</code>
              </figcaption>
              <CodeSample code={sample} label={code.label} />
            </figure>
          </div>
        </section>

        <Hydrate when={never()} fallback={<Palette />}>
          <Palette />
        </Hydrate>

        <Hydrate when={visible({ rootMargin: "120px" })}>
          <ShipSection />
        </Hydrate>

        <Hydrate when={visible({ rootMargin: "120px" })}>
          <CloudSection />
        </Hydrate>

        <Hydrate when={never()} fallback={<InfrastructureSection />}>
          <InfrastructureSection />
        </Hydrate>

        <Hydrate when={visible({ rootMargin: "120px" })}>
          <FernwayShowcase />
        </Hydrate>

        <section className="start-section band" aria-labelledby="start-title">
          <div className="wrap">
            <h2 id="start-title">{start.title}</h2>
            <p className="body-copy">{start.intro}</p>
            <a className="action" href={url("/docs/installation/")}>
              {start.link} <Arrow />
            </a>
            <ul className="start-links">
              <li>
                <a className="text-link" href={frameworkUrl}>
                  {start.framework}
                </a>
              </li>
            </ul>
          </div>
        </section>

        <Hydrate when={never()} fallback={<Credit />}>
          <Credit />
        </Hydrate>
      </main>
      <Footer />
    </div>
  );
}
