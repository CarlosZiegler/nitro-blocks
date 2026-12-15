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
      <span>Nitro</span>
      <small>Blocks</small>
    </span>
  );
}
export function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <title>GitHub</title>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export function GitHubButton() {
  const { t } = useLocale();
  const label = t("Nitro Blocks on GitHub");
  return (
    <a className="icon-button" href={kitRepositoryUrl} aria-label={label} title={label}>
      <GitHubIcon />
    </a>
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
          {t("Nitro Blocks is a work in progress.")}{" "}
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
        <nav className="bar" aria-label={t("Main navigation")}>
          <a className="home" href={url("/")} aria-label="Nitro Blocks">
            <Logo />
          </a>
          <div className="primary">
            <a href={url("/docs/")}>{t("Docs")}</a>
            <a href={url("/docs/components/")}>{t("Components")}</a>
            <a href={url(changelogPath)}>{t(changelogTitle)}</a>
          </div>
          <div className="tools">
            <GitHubButton />
            <LanguageMenu />
            <ThemeToggle />
          </div>
        </nav>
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
            ["Nitro Blocks on GitHub", kitRepositoryUrl],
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
