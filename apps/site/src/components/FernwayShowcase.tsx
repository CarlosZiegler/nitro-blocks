import { useLocale } from "../lib/locale";
import { PlaybackToggle, PreviewVideo, usePreviewPlayback, type PreviewAsset } from "./PreviewVideo";

const fernway: PreviewAsset = {
  mp4: "/videos/fernway-tour.mp4",
  webm: "/videos/fernway-tour.webm",
  poster: "/videos/fernway-tour.jpg",
  width: 640,
  height: 1392,
};

export function FernwayShowcase() {
  const {
    landing: { showcase, appDemo },
  } = useLocale();
  const playback = usePreviewPlayback();
  return (
    <section className="showcase-section band" aria-labelledby="showcase-title">
      <div className="wrap split-block">
        <div className="showcase-copy">
          <h2 id="showcase-title">{showcase.title}</h2>
          <p className="body-copy">{showcase.text}</p>
          <PlaybackToggle playback={playback} play={appDemo.play} pause={appDemo.pause} />
        </div>
        <figure className="showcase-recording device-frame">
          <PreviewVideo asset={fernway} label={showcase.movie} requested={playback.requested} />
        </figure>
      </div>
    </section>
  );
}
