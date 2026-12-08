import { cloudGalleryScreens, cloudScreenshotPath, cloudScreenshots, type CloudScreen } from "../lib/cloud-screenshots";
import { useLocale } from "../lib/locale";

export function CloudScreenshot({ screen, alt }: { screen: CloudScreen; alt?: string }) {
  const { t } = useLocale();

  return (
    <div className="cloud-screenshot">
      {(["light", "dark"] as const).map((theme) => (
        <picture key={theme} className={`cloud-screenshot-${theme}`}>
          <source
            media="(max-width: 600px)"
            srcSet={cloudScreenshotPath(screen, theme, "mobile")}
            width={390}
            height={700}
          />
          <img
            src={cloudScreenshotPath(screen, theme, "desktop")}
            width={1200}
            height={800}
            alt={alt ?? t(cloudScreenshots[screen])}
            loading="lazy"
            decoding="async"
          />
        </picture>
      ))}
    </div>
  );
}

export function CloudScreenshotGallery() {
  const { t } = useLocale();

  return (
    <>
      <CloudScreenshot screen="overview" />
      <details className="cloud-screenshot-gallery">
        <summary>{t("More dashboard views")}</summary>
        {cloudGalleryScreens.slice(1).map((screen) => (
          <CloudScreenshot key={screen} screen={screen} />
        ))}
      </details>
    </>
  );
}
