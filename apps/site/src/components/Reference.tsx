import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useLocale } from "../lib/locale";
import { useTheme } from "next-themes";
import type { catalogView } from "../lib/pages";

export type FamilyMedia = {
  shots: {
    src: string;
    size: { width: number; height: number };
    appearance: string;
    crop?: { top: number; height: number };
  }[];
  /** A silent recording of the family's signature interaction in the example app. */
  clip?: { src: string; poster?: string; size?: { width: number; height: number } };
};
const modes: Record<string, string> = { light: "Light", dark: "Dark", glass: "Liquid Glass" };
function Panels({
  name,
  group,
  preferred,
  items,
}: {
  name: string;
  group: number;
  preferred: number;
  items: { label: string; content: ReactNode }[];
}) {
  const [selected, setActive] = useState<number>();
  const active = selected ?? preferred;
  const tabId = (index: number) => `tab-${group}-${index}`;
  const panelId = (index: number) => `tab-panel-${group}-${index}`;
  useEffect(() => {
    let frame = 0;
    function openLinkedPanel() {
      const match = /^#tab-panel-(\d+)-(\d+)$/.exec(location.hash);
      if (!match || Number(match[1]) !== group || Number(match[2]) >= items.length) return;
      setActive(Number(match[2]));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        document.getElementById(match[0].slice(1))?.scrollIntoView(),
      );
    }
    openLinkedPanel();
    window.addEventListener("hashchange", openLinkedPanel);
    return () => {
      window.removeEventListener("hashchange", openLinkedPanel);
      cancelAnimationFrame(frame);
    };
  }, [group, items.length]);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div>
      <div className="reference-tabs" role="tablist" aria-label={name}>
        {items.map(({ label }, i) => (
          <button
            key={label}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            id={tabId(i)}
            aria-controls={panelId(i)}
            aria-selected={i === active}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              const target = (
                {
                  ArrowLeft: (i + items.length - 1) % items.length,
                  ArrowRight: (i + 1) % items.length,
                  Home: 0,
                  End: items.length - 1,
                } as Record<string, number>
              )[e.key];
              if (target !== undefined) {
                e.preventDefault();
                setActive(target);
                tabs.current[target]?.focus();
              }
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {items.map(({ label, content }, i) => (
        <div
          key={label}
          role="tabpanel"
          id={panelId(i)}
          aria-labelledby={tabId(i)}
          hidden={i !== active}
        >
          {content}
        </div>
      ))}
    </div>
  );
}
function Capture({ shot, name }: { shot: FamilyMedia["shots"][number]; name: string }) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const alt = name + " · " + t(modes[shot.appearance]);
  const { crop, size } = shot;
  return (
    <figure className="device-capture">
      <figcaption>
        {t("Example app")}
        <button type="button" className="capture-open" onClick={() => dialog.current?.showModal()}>
          {t("Open full size")}
        </button>
      </figcaption>
      <img
        src={shot.src}
        alt={alt}
        {...size}
        style={
          crop && {
            aspectRatio: `${size.width} / ${crop.height}`,
            objectPosition: `center ${(100 * crop.top) / (size.height - crop.height)}%`,
          }
        }
        decoding="async"
        loading="lazy"
      />
      <dialog
        ref={dialog}
        className="capture-dialog"
        aria-label={alt}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <form method="dialog">
          <button className="capture-close" aria-label={t("Close")}>
            <X size={20} aria-hidden="true" />
          </button>
        </form>
        <img src={shot.src} alt={alt} {...shot.size} decoding="async" loading="lazy" />
      </dialog>
    </figure>
  );
}
function Recording({ clip, name }: { clip: NonNullable<FamilyMedia["clip"]>; name: string }) {
  const { t } = useLocale();
  return (
    <figure className="device-capture device-recording">
      <figcaption>{t("Example app")}</figcaption>
      <video
        src={clip.src}
        poster={clip.poster}
        width={clip.size?.width}
        height={clip.size?.height}
        preload="none"
        muted
        playsInline
        controls
        aria-label={name + " · " + t("Interaction")}
      ></video>
    </figure>
  );
}
export function AppearancePreview({ media, name }: { media: FamilyMedia; name: string }) {
  const { t } = useLocale();
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const preferred = Math.max(
    0,
    media.shots
      .filter((shot) => shot.appearance !== "glass")
      .findIndex((shot) => mounted && shot.appearance === resolvedTheme),
  );
  // Light and Dark already show each family's Liquid Glass sections, so glass captures are not a tab.
  const items = media.shots
    .filter((s) => s.appearance !== "glass")
    .map((s) => ({
      label: t(modes[s.appearance]),
      content: <Capture name={name} shot={s} />,
    }));
  if (media.clip)
    items.push({ label: t("Interaction"), content: <Recording clip={media.clip} name={name} /> });
  return (
    <div className="appearance-preview">
      <Panels group={0} preferred={preferred} name={t("Preview")} items={items} />
    </div>
  );
}
export const CatalogContext = createContext<{
  query: string;
  groups: ReturnType<typeof catalogView>["groups"];
} | null>(null);

export function Catalog() {
  const { t } = useLocale();
  const catalog = use(CatalogContext);
  if (!catalog) return null;
  const { query, groups } = catalog;
  const count = groups.reduce((n, g) => n + g.entries.length, 0);
  return (
    <div className="catalog">
      <input
        type="search"
        className="catalog-filter"
        aria-label={t("Filter components")}
        placeholder={t("Filter components")}
        value={query}
        onChange={(e) => {
          const q = e.target.value;
          const url = new URL(location.href);
          if (q) url.searchParams.set("q", q);
          else url.searchParams.delete("q");
          history.replaceState(history.state, "", url);
        }}
      />
      <p className="catalog-status" role="status" aria-live="polite">
        {count === 0
          ? t("No matching components")
          : t("Matching families: {count}").replace("{count}", String(count))}
      </p>
      {groups.map((g) => (
        <section key={g.id}>
          <h2 id={g.id}>{g.title}</h2>
          {g.entries.map((page) => (
            <div className="catalog-row" key={page.url}>
              <a className="catalog-item" href={page.url}>
                <strong>{page.title}</strong>
                <small>{page.description}</small>
              </a>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
