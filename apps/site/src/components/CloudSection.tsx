import { useHydrated } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import type { CloudScreen } from "../lib/cloud-screenshots";
import { CloudScreenshot } from "./CloudScreenshot";
import { useLocale } from "../lib/locale";

type PerspectiveShot = {
  id: CloudScreen;
  label: string;
  caption: string;
  alt: string;
};

type PerspectiveShotsProps = {
  shots: readonly PerspectiveShot[];
  switcherLabel: string;
};

const screens = ["overview", "adoption", "build-detail", "health", "crash-detail"] as const;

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

/**
 * Interactive angled perspective stack for multi-screen product dashboards.
 * Accepts plain image paths so shots can be swapped without touching layout logic.
 */
export function PerspectiveShots({ shots, switcherLabel }: PerspectiveShotsProps) {
  const baseId = useId();
  const hydrated = useHydrated();
  const [activeIndex, setActiveIndex] = useState(0);
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [scrollCue, setScrollCue] = useState({ start: false, end: false });
  const count = shots.length;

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

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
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
      setActiveIndex(target);
      tabRefs.current[target]?.focus({ preventScroll: true });
      tabRefs.current[target]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  const active = shots[activeIndex]!;
  // Depth order relative to the selected shot: 0 = front hero plane, 1 = mid plane, 2 = back plane.
  const ordered = shots.map((shot, index) => {
    const depth = (index - activeIndex + count) % count;
    return { shot, index, depth };
  });

  return (
    <div className="perspective-showcase">
      <div className="perspective-controls">
        <div
          className="tablist-scroll"
          data-scroll-start={scrollCue.start ? "true" : undefined}
          data-scroll-end={scrollCue.end ? "true" : undefined}
        >
          <div
            ref={tablistRef}
            className="perspective-tablist"
            role="tablist"
            aria-label={switcherLabel}
          >
            {shots.map((shot, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={shot.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  disabled={!hydrated}
                  role="tab"
                  id={`${baseId}-tab-${shot.id}`}
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveIndex(index)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                >
                  {shot.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="perspective-caption" aria-hidden="true">
          {shots.map((shot) => (
            <p key={shot.id} data-inactive={shot.id !== active.id || undefined}>
              {shot.caption}
            </p>
          ))}
        </div>
        <p className="visually-hidden" aria-live="polite" aria-atomic="true">
          {active.caption}
        </p>
      </div>

      <div
        className="perspective-stage"
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${active.id}`}
      >
        <div className="perspective-scene">
          {ordered.map(({ shot, index, depth }) => {
            const isFront = depth === 0;
            const visibleLayer = depth <= 2;
            return (
              <figure
                key={shot.id}
                className={`perspective-shot perspective-depth-${Math.min(depth, 3)}`}
                aria-hidden={!isFront}
                onClick={!isFront && visibleLayer ? () => setActiveIndex(index) : undefined}
              >
                <div className="perspective-chrome" aria-hidden="true">
                  <span className="chrome-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="chrome-title">{shot.label}</span>
                </div>
                <div className="perspective-frame">
                  <CloudScreenshot screen={shot.id} alt={isFront ? shot.alt : ""} />
                </div>
              </figure>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CloudSection() {
  const {
    landing: { cloud },
    url,
  } = useLocale();

  const shots: PerspectiveShot[] = screens.map((id, index) => ({
    id,
    label: cloud.shots[index]!.label,
    caption: cloud.shots[index]!.caption,
    alt: cloud.shots[index]!.alt,
  }));

  return (
    <section className="cloud-section band" aria-labelledby="cloud-title">
      <div className="wrap">
        <div className="section-top">
          <div>
            <p className="eyebrow">{cloud.eyebrow}</p>
            <h2 id="cloud-title">{cloud.title}</h2>
            <p>{cloud.intro}</p>
          </div>
          <a className="text-link" href={url("/docs/nitro-cloud/")}>
            {cloud.link} <ArrowIcon />
          </a>
        </div>

        <PerspectiveShots shots={shots} switcherLabel={cloud.switcherLabel} />

        <dl className="cloud-pillars">
          {cloud.pillars.map(({ title, detail }) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
