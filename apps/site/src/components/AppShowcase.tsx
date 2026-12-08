import { useHydrated } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { PlaybackToggle, PreviewVideo, usePreviewPlayback, type PreviewAsset } from "./PreviewVideo";
import { useLocale } from "../lib/locale";

export type AppSceneId = "components" | "effects" | "liveline" | "sheets" | "ota";

type SceneAsset = PreviewAsset & {
  id: AppSceneId;
  href: string;
};

const SCENE_ASSETS: readonly SceneAsset[] = [
  {
    id: "components",
    mp4: "/videos/landing-components.mp4",
    webm: "/videos/landing-components.webm",
    poster: "/videos/landing-components.webp",
    width: 640,
    height: 1392,
    href: "/docs/components/control-field/",
  },
  {
    id: "effects",
    mp4: "/videos/landing-effects.mp4",
    webm: "/videos/landing-effects.webm",
    poster: "/videos/landing-effects.webp",
    width: 640,
    height: 1392,
    href: "/docs/components/thinking-orb/",
  },
  {
    id: "liveline",
    mp4: "/videos/landing-liveline.mp4",
    webm: "/videos/landing-liveline.webm",
    poster: "/videos/landing-liveline.webp",
    width: 640,
    height: 1392,
    href: "/docs/components/live-line/",
  },
  {
    id: "sheets",
    mp4: "/videos/landing-sheets.mp4",
    webm: "/videos/landing-sheets.webm",
    poster: "/videos/landing-sheets.webp",
    width: 640,
    height: 1392,
    href: "/docs/components/sheet/",
  },
  {
    id: "ota",
    mp4: "/videos/landing-ota.mp4",
    webm: "/videos/landing-ota.webm",
    poster: "/videos/landing-ota.webp",
    width: 640,
    height: 1392,
    href: "/docs/ota-updates/",
  },
];

function ArrowIcon() {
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

export function AppShowcase() {
  const {
    landing: { appDemo },
    url,
  } = useLocale();
  const baseId = useId();
  const hydrated = useHydrated();
  const [activeIndex, setActiveIndex] = useState(0);
  const playback = usePreviewPlayback();
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [scrollCue, setScrollCue] = useState({ start: false, end: false });

  const asset = SCENE_ASSETS[activeIndex]!;
  const sceneCopy = appDemo.scenes[activeIndex]!;
  useEffect(() => {
    const list = tablistRef.current;
    if (!list) return;
    const syncScroll = () => {
      const start = list.scrollLeft > 4;
      const end = list.scrollLeft + list.clientWidth < list.scrollWidth - 4;
      setScrollCue((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    syncScroll();
    list.addEventListener("scroll", syncScroll, { passive: true });
    window.addEventListener("resize", syncScroll);
    return () => {
      list.removeEventListener("scroll", syncScroll);
      window.removeEventListener("resize", syncScroll);
    };
  }, []);

  function selectTab(nextIndex: number, focusTab = false) {
    setActiveIndex(nextIndex);
    const button = tabRefs.current[nextIndex];
    if (button) {
      const list = tablistRef.current;
      if (list) {
        const tab = button.getBoundingClientRect();
        const view = list.getBoundingClientRect();
        if (tab.left < view.left) list.scrollLeft += tab.left - view.left;
        if (tab.right > view.right) list.scrollLeft += tab.right - view.right;
      }
      if (focusTab) button.focus({ preventScroll: true });
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = SCENE_ASSETS.length;
    const target = (
      {
        ArrowRight: (index + 1) % count,
        ArrowLeft: (index + count - 1) % count,
        Home: 0,
        End: count - 1,
      } as Record<string, number>
    )[event.key];
    if (target !== undefined) {
      event.preventDefault();
      selectTab(target, true);
    }
  }

  return (
    <section className="app-demo-section band" aria-labelledby="app-demo-title">
      <div className="wrap app-demo-grid">
        <div className="app-demo-copy">
          <p className="eyebrow">{appDemo.eyebrow}</p>
          <h2 id="app-demo-title">{appDemo.title}</h2>
          <p className="body-copy">{appDemo.intro}</p>

          <div
            className="tablist-scroll"
            data-scroll-start={scrollCue.start ? "true" : undefined}
            data-scroll-end={scrollCue.end ? "true" : undefined}
          >
            <div
              ref={tablistRef}
              className="scene-tablist"
              role="tablist"
              aria-label={appDemo.switcherLabel}
            >
              {SCENE_ASSETS.map((item, index) => {
                const copy = appDemo.scenes[index]!;
                const selected = index === activeIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    disabled={!hydrated}
                    role="tab"
                    id={`${baseId}-tab-${item.id}`}
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel-${item.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectTab(index)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                  >
                    {copy.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="scene-panels">
            {SCENE_ASSETS.map((item, index) => {
              const copy = appDemo.scenes[index]!;
              const selected = index === activeIndex;
              return (
                <div
                  key={item.id}
                  className="scene-panel"
                  role="tabpanel"
                  id={`${baseId}-panel-${item.id}`}
                  aria-labelledby={`${baseId}-tab-${item.id}`}
                  inert={!selected}
                >
                  <span className="scene-tag">{copy.tag}</span>
                  <h3>{copy.headline}</h3>
                  <p>{copy.summary}</p>
                </div>
              );
            })}
            <div className="scene-footer">
              <div className="scene-links">
                {SCENE_ASSETS.map((item, index) => (
                  <a
                    className="text-link"
                    key={item.id}
                    href={url(item.href)}
                    inert={index !== activeIndex}
                  >
                    {appDemo.scenes[index]!.link} <ArrowIcon />
                  </a>
                ))}
              </div>
              <PlaybackToggle playback={playback} play={appDemo.play} pause={appDemo.pause} />
            </div>
          </div>
        </div>

        <div className="app-demo-stage">
          <figure className="device-frame">
            <PreviewVideo key={asset.id} asset={asset} label={sceneCopy.alt} requested={playback.requested} />
          </figure>
        </div>
      </div>
    </section>
  );
}
