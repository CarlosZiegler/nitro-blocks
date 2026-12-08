import { useId, type ReactNode } from "react";
import {
  ArrowUpRight,
  Boxes,
  CircleAlert,
  CodeXml,
  FlaskConical,
  Info,
  Layers,
  Lightbulb,
  Package,
  Rocket,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import { useLocale } from "../lib/locale";

type Body = { children: ReactNode };

export function Steps({ children }: Body) {
  return <div className="guide-steps">{children}</div>;
}

const callouts = {
  note: { Icon: Info, label: "Note" },
  tip: { Icon: Lightbulb, label: "Tip" },
  warning: { Icon: TriangleAlert, label: "Warning" },
  danger: { Icon: CircleAlert, label: "Danger" },
};

export function Callout({ kind = "note", children }: Body & { kind?: keyof typeof callouts }) {
  const { t } = useLocale();
  const { Icon, label } = callouts[kind];
  return (
    <aside className="guide-callout" data-kind={kind} aria-label={t(label)}>
      <Icon aria-hidden="true" size={18} />
      <div>
        <strong>{t(label)}</strong>
        {children}
      </div>
    </aside>
  );
}

export function CardGrid({ children }: Body) {
  return <div className="guide-card-grid">{children}</div>;
}

const cardIcons = {
  boxes: Boxes,
  code: CodeXml,
  layers: Layers,
  package: Package,
  rocket: Rocket,
  test: FlaskConical,
};

export function LinkCard({
  href,
  icon,
  title,
  description,
}: {
  href: string;
  icon: keyof typeof cardIcons;
  title: string;
  description: string;
}) {
  const Icon = cardIcons[icon];
  return (
    <a className="guide-link-card" href={href}>
      <Icon className="guide-card-icon" size={20} aria-hidden="true" />
      <span className="guide-card-title">{title}</span>
      <span className="guide-card-description">{description}</span>
      <ArrowUpRight className="guide-card-arrow" size={16} aria-hidden="true" />
    </a>
  );
}

type FigureProps = {
  caption: string;
  width: number;
  height: number;
} & (
  | { src: string; darkSrc?: string; alt: string; video?: never }
  | { video: string; poster: string; src?: never }
);

export function Figure(props: FigureProps) {
  const { caption, width, height } = props;
  const captionId = useId();
  return (
    <figure className="guide-figure" style={{ maxWidth: width < height ? "19rem" : undefined }}>
      {props.video !== undefined ? (
        <video
          aria-labelledby={captionId}
          width={width}
          height={height}
          style={{ aspectRatio: `${width} / ${height}` }}
          src={props.video}
          poster={props.poster}
          controls
          muted
          loop
          playsInline
          preload="none"
        />
      ) : (
        <>
          <img
            width={width}
            height={height}
            loading="lazy"
            decoding="async"
            src={props.src}
            alt={props.alt}
            className={props.darkSrc && "guide-image-light"}
          />
          {props.darkSrc && (
            <img
              className="guide-image-dark"
              width={width}
              height={height}
              loading="lazy"
              decoding="async"
              src={props.darkSrc}
              alt={props.alt}
            />
          )}
        </>
      )}
      <figcaption id={props.video !== undefined ? captionId : undefined}>{caption}</figcaption>
    </figure>
  );
}

export function PlatformBadges({ ios, android }: { ios?: string; android?: string }) {
  return (
    <ul className="guide-platforms" role="list">
      {[
        ["iOS", ios],
        ["Android", android],
      ].map(
        ([platform, support]) =>
          support && (
            <li key={platform}>
              <Smartphone size={15} aria-hidden="true" />
              <strong>{platform}</strong>
              <span>{support}</span>
            </li>
          ),
      )}
    </ul>
  );
}

export function CompareTable({ children }: Body) {
  return <div className="guide-compare">{children}</div>;
}

export function FileTree({ children }: Body) {
  return <div className="guide-file-tree">{children}</div>;
}
