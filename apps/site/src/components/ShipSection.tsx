import { useHydrated } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { useLocale } from "../lib/locale";
import { shipSamples } from "../lib/samples";
import { CodeSample } from "./CodeSample";

type ShipTrack = "ios" | "android" | "ota";

const SHIP_TRACKS: readonly {
  id: ShipTrack;
  command: string;
  code: string;
}[] = [
  { id: "ios", command: "nitro-ship · ios", code: shipSamples.ios },
  { id: "android", command: "nitro-ship · android", code: shipSamples.android },
  { id: "ota", command: "nitro-ship · update", code: shipSamples.ota },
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

export function ShipSection() {
  const {
    landing: { ship },
    url,
  } = useLocale();
  const baseId = useId();
  const hydrated = useHydrated();
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeTrack = SHIP_TRACKS[activeIndex]!;
  const trackLabel = ship.tracks[activeIndex]!;

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = SHIP_TRACKS.length;
    const next = (
      {
        ArrowRight: (index + 1) % count,
        ArrowLeft: (index + count - 1) % count,
        Home: 0,
        End: count - 1,
      } as Record<string, number>
    )[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActiveIndex(next);
      tabRefs.current[next]?.focus();
    }
  }

  return (
    <section className="ship-section band" aria-labelledby="ship-title">
      <div className="wrap ship-grid">
        <div className="ship-copy">
          <p className="eyebrow">{ship.eyebrow}</p>
          <h2 id="ship-title">{ship.title}</h2>
          <p className="body-copy">{ship.intro}</p>

          <dl className="ship-ledger">
            {ship.points.map(({ term, detail }) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>

          <div className="ship-links">
            <a className="text-link" href={url("/docs/nitro-ship-vs-eas/")}>
              {ship.compareLink} <ArrowIcon />
            </a>
            <a className="text-link" href={url("/docs/publish-your-app/")}>
              {ship.guideLink} <ArrowIcon />
            </a>
          </div>
        </div>

        <div className="release-console">
          <div className="console-head">
            <code>{activeTrack.command}</code>
            <div className="console-tabs" role="tablist" aria-label={ship.switcherLabel}>
              {SHIP_TRACKS.map((track, index) => {
                const selected = index === activeIndex;
                return (
                  <button
                    key={track.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    disabled={!hydrated}
                    role="tab"
                    id={`${baseId}-tab-${track.id}`}
                    aria-selected={selected}
                    aria-controls={`${baseId}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveIndex(index)}
                    onKeyDown={(event) => handleKeyDown(event, index)}
                  >
                    {ship.tracks[index]!.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div
            role="tabpanel"
            id={`${baseId}-panel`}
            aria-labelledby={`${baseId}-tab-${activeTrack.id}`}
          >
            <CodeSample code={activeTrack.code} label={trackLabel.aria} lang="bash" />
            <p className="console-note">{trackLabel.note}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
