import { useHydrated } from "@tanstack/react-router";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export type PreviewAsset = {
  mp4: string;
  webm: string;
  poster: string;
  width: number;
  height: number;
};

const minimumVisibility = 0.25;
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(callback: () => void) {
  const preference = matchMedia(reducedMotionQuery);
  preference.addEventListener("change", callback);
  return () => preference.removeEventListener("change", callback);
}

export function usePreviewPlayback() {
  const reducedMotion = useSyncExternalStore(
    subscribeToMotion,
    () => matchMedia(reducedMotionQuery).matches,
    () => true,
  );
  const [override, setOverride] = useState<boolean>();
  const requested = override ?? !reducedMotion;
  return { requested, toggle: () => setOverride(!requested) };
}

export function PlaybackToggle({
  playback,
  play,
  pause,
}: {
  playback: ReturnType<typeof usePreviewPlayback>;
  play: string;
  pause: string;
}) {
  const hydrated = useHydrated();
  return (
    <button type="button" className="playback-toggle" disabled={!hydrated} onClick={playback.toggle}>
      <span aria-hidden={playback.requested}>
        <Play size={15} aria-hidden="true" />
        {play}
      </span>
      <span aria-hidden={!playback.requested}>
        <Pause size={15} aria-hidden="true" />
        {pause}
      </span>
    </button>
  );
}

export function PreviewVideo({
  asset,
  label,
  requested,
}: {
  asset: PreviewAsset;
  label: string;
  requested: boolean;
}) {
  const screen = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const node = screen.current;
    if (!node) return;
    let inViewport = false;
    const sync = () => setVisible(inViewport && document.visibilityState === "visible");
    const observer = new IntersectionObserver(
      ([entry]) => {
        inViewport = entry.isIntersecting && entry.intersectionRatio >= minimumVisibility;
        sync();
      },
      { threshold: minimumVisibility },
    );
    observer.observe(node);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    const element = video.current;
    if (requested && visible) {
      if (!started) setStarted(true);
      else void element?.play().catch(() => {});
    } else {
      element?.pause();
    }
    return () => element?.pause();
  }, [requested, started, visible]);

  const { poster, mp4, webm, width, height } = asset;
  return (
    <div className="device-screen" ref={screen} style={{ aspectRatio: `${width} / ${height}` }}>
      {started ? (
        <video
          ref={video}
          width={width}
          height={height}
          poster={poster}
          aria-label={label}
          preload="none"
          autoPlay={requested && visible}
          muted
          playsInline
          loop
        >
          <source src={mp4} type="video/mp4" />
          <source src={webm} type='video/webm; codecs="vp9"' />
        </video>
      ) : (
        <img src={poster} width={width} height={height} alt={label} loading="lazy" decoding="async" />
      )}
    </div>
  );
}
