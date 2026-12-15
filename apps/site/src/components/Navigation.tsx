import { useId } from "react";
import { useTheme } from "next-themes";
import { Globe, Moon, Sun } from "lucide-react";
import { languageNames, languageTag, languages, pathFor } from "../lib/languages";
import { useLocale } from "../lib/locale";
import { frameworkUrl, frameworkRepositoryUrl, kitRepositoryUrl } from "../lib/site";
import { changelogPath, changelogTitle } from "../lib/changelog";

export function Logo({ height = 24 }: { height?: number }) {
  const id = useId();
  return (
    <span className="logo" style={{ fontSize: height }} translate="no">
      <svg viewBox="0 0 64 64" width={height} height={height} aria-hidden="true">
        <defs>
          <mask id={id}>
            <rect width="64" height="64" fill="white" />
            <rect x="18" y="18" width="44" height="44" rx="14" fill="black" />
          </mask>
        </defs>
        <rect x="4" y="4" width="36" height="36" rx="10" fill="var(--ink)" mask={`url(#${id})`} />
        <rect x="22" y="22" width="38" height="38" rx="11" fill="var(--logo-orange)" />
        <path
          d="M28.5 47V37a8.5 8.5 0 0 1 8.5-8.5h10"
          stroke="white"
          fill="none"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
      <span>NitroUI</span>
      <small>Kit</small>
    </span>
  );
}
export function LanguageMenu() {
  const { path, lang, t } = useLocale();
  const pop = useId();
  return (
    <span className="language-control">
      <button className="icon-button" popoverTarget={pop} aria-label={t("Language")}>
        <Globe size={19} />
      </button>
      <span id={pop} popover="auto" className="language-menu">
        {languages.map((l) => (
          <a
            key={l}
            href={pathFor(l, path)}
            lang={languageTag(l)}
            hrefLang={languageTag(l)}
            aria-current={l === lang ? "true" : undefined}
          >
            {languageNames[l]}
          </a>
        ))}
      </span>
    </span>
  );
}
export function WipBanner() {
  const { t } = useLocale();
  return (
    <div className="wip-banner" role="note">
      <div className="wip-banner-inner">
        <span aria-hidden="true" className="wip-banner-dot" />
        <span>
          {t("NitroUI Kit is a work in progress.")}{" "}
          <a href={kitRepositoryUrl}>{t("View source on GitHub")}</a>
        </span>
      </div>
    </div>
  );
}
export function Header() {
  const { t, url } = useLocale();
  return (
    <>
      <a className="skip-link" href="#main">
        {t("Skip to content")}
      </a>
      <header className="site-header">
        <div className="bar">
          <a className="home" href={url("/")} aria-label="NitroUI Kit">
            <Logo />
          </a>
          <nav className="primary" aria-label={t("Main navigation")}>
            <a href={url("/docs/")}>{t("Docs")}</a>
            <a href={url("/docs/components/")}>{t("Components")}</a>
            <a href={url(changelogPath)}>{t(changelogTitle)}</a>
          </nav>
          <div className="tools">
            <LanguageMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>
    </>
  );
}
export function ThemeToggle() {
  const { t } = useLocale();
  const theme = useTheme();
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={t("Theme")}
      onClick={() => theme.setTheme(theme.resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="sun" size={20} />
      <Moon className="moon" size={20} />
    </button>
  );
}

export function Footer() {
  const { t, url } = useLocale();
  return (
    <footer className="site-footer">
      <div className="inner">
        <div>
          <a className="brand" href={url("/")}>
            <Logo height={25} />
          </a>
          <p>
            {t("Native controls, system materials and typed React components for NitroUI apps.")}
          </p>
        </div>
        <nav aria-label={t("Project links")}>
          {[
            ["Documentation", url("/docs/")],
            ["Components", url("/docs/components/")],
            [changelogTitle, url(changelogPath)],
            ["Community", url("/docs/community/")],
            ["Built for NitroUI", frameworkUrl],
            ["NitroUI Kit on GitHub", kitRepositoryUrl],
            ["NitroUI on GitHub", frameworkRepositoryUrl],
            ["Privacy policy", url("/privacy/")],
          ].map(([label, href]) => (
            <a key={href} href={href}>
              {t(label)}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
