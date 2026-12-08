import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { encode } from "uqr";
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  CrossIcon,
  DotIcon,
  RollbackIcon,
  SpinnerIcon,
} from "./icons.tsx";
import { useNow } from "./now.tsx";
import { Badge as ReuiBadge, type BadgeProps } from "./reui/badge.tsx";
import { Button } from "./reui/button.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./reui/select.tsx";
import { Frame, FrameFooter, FrameHeader, FramePanel } from "./reui/frame.tsx";
import { cn } from "../lib/utils.ts";
import { type Period, periodLabel, periods } from "../lib/period.ts";

const copy = { copied: "Copied" } as const;

export type Tone = "ok" | "bad" | "warn" | "info" | "accent" | "neutral";

const tones: Record<string, Tone> = {
  succeeded: "ok",
  available_to_testers: "ok",
  confirmed: "ok",
  ready: "ok",
  active: "ok",
  verified: "ok",
  running: "info",
  uploading: "info",
  uploaded: "info",
  processing: "info",
  publish: "accent",
  observed: "neutral",
  failed: "bad",
  launch_failed: "bad",
  ota_rolled_back: "bad",
  revoked: "bad",
  rollback: "warn",
  launch_fallback: "warn",
  ota_rejected: "warn",
  pending: "warn",
  canceled: "neutral",
  unknown: "neutral",
};

const labels: Record<string, string> = {
  available_to_testers: "Available to testers",
  ota_rolled_back: "Rolled back",
  ota_rejected: "Rejected",
  launch_failed: "Launch failed",
  launch_fallback: "Fell back",
};

/** The status words people read, in sentence case. */
export function statusLabel(value: string): string {
  const label = labels[value] ?? value.replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function BadgeIcon({ tone, value }: { tone: Tone; value: string }) {
  if (value === "rollback" || value === "ota_rolled_back") return <RollbackIcon />;
  if (value === "running" || value === "uploading") return <SpinnerIcon />;
  switch (tone) {
    case "ok":
      return <CheckIcon />;
    case "bad":
      return <CrossIcon />;
    case "warn":
      return <AlertIcon />;
    case "info":
      return <ClockIcon />;
    default:
      return <DotIcon />;
  }
}

const badgeVariant = {
  ok: "success-light",
  bad: "destructive-light",
  warn: "warning-light",
  info: "info-light",
  accent: "primary-light",
  neutral: "outline",
} as const satisfies Record<Tone, BadgeProps["variant"]>;

/** A status chip (ReUI Badge). The icon and the words carry the state, so color is never the only signal. */
export function Badge({ value, tone, label }: { value: string; tone?: Tone; label?: string }) {
  const resolved = tone ?? tones[value] ?? "neutral";
  return (
    <ReuiBadge className="badge" data-tone={resolved} variant={badgeVariant[resolved]} size="lg">
      <BadgeIcon tone={resolved} value={value} />
      {label ?? statusLabel(value)}
    </ReuiBadge>
  );
}

export function platformName(value: string): string {
  return value === "ios" ? "iOS" : value === "android" ? "Android" : value;
}

export function Platform({ value }: { value: string }) {
  return (
    <span className="platform" data-platform={value}>
      {platformName(value)}
    </span>
  );
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });

export function ago(value: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(value) - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export function utcLabel(value: string): string {
  return `${new Date(value).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/**
 * A point in time. Relative ("3 hr. ago") inside the project shell, with the exact UTC time in
 * the tooltip; absolute when `absolute` is set or outside the shell.
 */
export function Time({ value, absolute }: { value: string | null | undefined; absolute?: boolean }) {
  const now = useNow();
  if (!value) return <span className="muted">—</span>;
  const exact = utcLabel(value);
  return (
    <time dateTime={value} title={exact} className="nowrap">
      {absolute || now === null ? exact : ago(value, now)}
    </time>
  );
}

export function durationLabel(seconds: number): string {
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m`;
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`;
}

export function Duration({ from, to }: { from: string; to: string | null }) {
  if (!to) return <span className="muted">—</span>;
  const seconds = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return <span className="nowrap tabular">{durationLabel(seconds)}</span>;
}

export function bytes(value: number | null | undefined): string {
  if (!value) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function percent(part: number, whole: number): string {
  if (whole === 0) return "—";
  return `${Math.round((part / whole) * 1000) / 10}%`;
}

export const integer = new Intl.NumberFormat("en");

/** A share in 0..1 as a percent with `digits` decimals, or an em dash when unknown. */
export function share(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined ? "—" : `${(value * 100).toFixed(digits)}%`;
}

export interface BarListItem {
  key: string;
  label: ReactNode;
  value: number;
  /** The visible number; defaults to the value. */
  display?: ReactNode;
  sub?: ReactNode;
}

/** Ranked rows with a proportional bar under each label; the number is always visible. */
export function BarList({ items, label, color = "var(--viz-1)" }: { items: BarListItem[]; label: string; color?: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul className="reasons" aria-label={label} style={{ ["--bar" as string]: color }}>
      {items.map((item) => (
        <li key={item.key}>
          <div className="reason-head">
            <span className="grow">{item.label}</span>
            <strong className="tabular">{item.display ?? integer.format(item.value)}</strong>
          </div>
          <div className="reason-bar" aria-hidden="true">
            <span style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
          {item.sub ? <span className="cell-sub">{item.sub}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** Copies a value and shows a check for two seconds. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="copy"
      data-copied={copied}
      aria-label={copied ? copy.copied : label}
      title={copied ? copy.copied : label}
      onClick={async (event) => {
        event.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

/** A digest or id, shortened, with the full value in the tooltip and an optional copy button. */
export function Hash({ value, length = 12, copy }: { value: string | null | undefined; length?: number; copy?: boolean }) {
  if (!value) return <span className="muted">—</span>;
  return (
    <span className="hash">
      <code title={value}>{value.length > length ? `${value.slice(0, length)}…` : value}</code>
      {copy ? <CopyButton value={value} label="Copy full value" /> : null}
    </span>
  );
}

/**
 * A card in ReUI's Frame: the title, description and actions sit on the muted frame, the content
 * on the raised panel inside it, and an optional footer strip below the panel.
 */
export function Card({
  title,
  description,
  aside,
  footer,
  flush,
  className,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Frame className={cn("card", className)}>
      {title ? (
        <FrameHeader className="card-head">
          <div className="card-title">
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          {aside ? <div className="card-aside">{aside}</div> : null}
        </FrameHeader>
      ) : null}
      <FramePanel className={flush ? "card-body flush" : "card-body"}>{children}</FramePanel>
      {footer ? <FrameFooter className="card-foot">{footer}</FrameFooter> : null}
    </Frame>
  );
}

/** A grid of KPI cards. */
export function Metrics({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="kpis" aria-label={label}>
      {children}
    </section>
  );
}

/** A colored tick and a short label, for KPI footers and inline legends. */
export function Tick({ tone, children }: { tone: Tone | "muted"; children: ReactNode }) {
  return (
    <span className="tick" data-tone={tone}>
      {children}
    </span>
  );
}

/**
 * A KPI card: an icon tile, a title and its context, the number, an optional visual, and a footer
 * strip of ticks. With `to`, the title is a link that covers the whole card.
 */
export function Kpi({
  icon,
  title,
  context,
  value,
  unit,
  badge,
  tone,
  link,
  footer,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  context?: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  badge?: ReactNode;
  tone?: "bad";
  link?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Frame className="kpi" data-linked={link ? "" : undefined}>
      <FramePanel className="kpi-panel">
        <div className="kpi-head">
          {icon ? (
            <span className="kpi-icon" aria-hidden="true">
              {icon}
            </span>
          ) : null}
          <div className="kpi-title">
            <span>{link ?? title}</span>
            {context ? <span>{context}</span> : null}
          </div>
        </div>
        <div className="kpi-value" data-tone={tone}>
          <strong>{value}</strong>
          {unit ? <span className="kpi-unit">{unit}</span> : null}
          {badge}
        </div>
        {children ? <div className="kpi-visual">{children}</div> : null}
      </FramePanel>
      {footer ? <FrameFooter className="kpi-foot">{footer}</FrameFooter> : null}
    </Frame>
  );
}

/** A KPI card without a visual: a label, a number and a note. */
export function Metric({
  label,
  value,
  note,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "bad";
  icon?: ReactNode;
}) {
  return <Kpi icon={icon} title={label} value={value} tone={tone} footer={note ? <span>{note}</span> : undefined} />;
}

/**
 * Change against the previous period. `better` says which direction is good, so a drop in
 * failures reads green. The arrow and the sign carry the direction for color-blind readers.
 */
export function Delta({
  value,
  unit = "%",
  better = "up",
  label,
}: {
  value: number | null;
  unit?: string;
  better?: "up" | "down";
  label: string;
}) {
  if (value === null || !Number.isFinite(value)) return null;
  const rounded = Math.round(value * 10) / 10;
  const tone = rounded === 0 ? "neutral" : (rounded > 0) === (better === "up") ? "good" : "bad";
  const text = `${rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}${Math.abs(rounded)}${unit}`;
  return (
    <span className="delta" data-tone={tone} title={label}>
      {rounded > 0 ? <ArrowUpIcon /> : rounded < 0 ? <ArrowDownIcon /> : null}
      <span className="visually-hidden">{label}: </span>
      {text}
    </span>
  );
}

/** A single share as a bar plus its number; the number is always visible. */
export function Meter({ value, label }: { value: number; label: string }) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div className="meter" role="img" aria-label={`${label}: ${Math.round(clamped * 100)}%`}>
      <div className="meter-track">
        <div className="meter-fill" style={{ ["--value" as string]: `${clamped * 100}%` }} />
      </div>
      <span className="meter-value">{Math.round(clamped * 100)}%</span>
    </div>
  );
}

export function Command({ children }: { children: string }) {
  return (
    <span className="command">
      <code>{children}</code>
      <CopyButton value={children} label="Copy command" />
    </span>
  );
}

/** Says why a place is empty and what makes it fill up. */
export function Empty({
  icon,
  title,
  children,
  command,
}: {
  icon?: ReactNode;
  title?: string;
  children?: ReactNode;
  command?: string;
}) {
  return (
    <div className="empty">
      {icon ? <div className="empty-icon">{icon}</div> : null}
      {title ? <strong>{title}</strong> : null}
      {children ? <p>{children}</p> : null}
      {command ? <Command>{command}</Command> : null}
    </div>
  );
}

export function PageHead({
  title,
  description,
  crumb,
  meta,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  crumb?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        {crumb ? <nav className="crumbs" aria-label="Breadcrumb">{crumb}</nav> : null}
        <h1>{title}</h1>
        {meta ? <div className="meta">{meta}</div> : null}
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

/** A labelled group of filter links; the current option carries aria-current. */
export function Segmented({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav className="segmented" aria-label={label}>
      {children}
    </nav>
  );
}

const interactive = "a, button, input, select, textarea, summary, [role='button']";

/**
 * A table whose rows open a detail page. Each row's main link carries `data-row-link`: a click
 * anywhere on the row follows it, and ArrowUp/ArrowDown (Home/End) move between row links.
 */
export function DataTable({
  label,
  head,
  children,
  short,
}: {
  label: string;
  head: ReactNode;
  children: ReactNode;
  short?: boolean;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const links = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>("a[data-row-link]")];
    const index = links.findIndex((link) => link === document.activeElement);
    if (index === -1) return;
    event.preventDefault();
    const target =
      event.key === "Home" ? 0 : event.key === "End" ? links.length - 1 : index + (event.key === "ArrowDown" ? 1 : -1);
    links[Math.max(0, Math.min(links.length - 1, target))]?.focus();
  };
  const onClick = (event: MouseEvent<HTMLTableSectionElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(interactive) || window.getSelection()?.toString()) return;
    target.closest("tr")?.querySelector<HTMLAnchorElement>("a[data-row-link]")?.click();
  };
  return (
    <div className={short ? "table-scroll short" : "table-scroll"} role="region" aria-label={label}>
      <table aria-label={label}>
        <thead>{head}</thead>
        <tbody onKeyDown={onKeyDown} onClick={onClick}>
          {children}
        </tbody>
      </table>
    </div>
  );
}

/** QR code rendered as SVG rects on the server; no script and no third-party request. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { data, size } = encode(value, { ecc: "M", border: 1 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <title>{label}</title>
      <path d={path} fill="#111" />
    </svg>
  );
}

export function Skeleton({ width = "100%", height = 14 }: { width?: number | string; height?: number | string }) {
  return <span className="skeleton" aria-hidden="true" style={{ width, height }} />;
}

/** The page shown while a route loads: the same layout with shimmering placeholders. */
export function PageSkeleton() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <div className="page-head-text">
        <Skeleton width={180} height={26} />
        <Skeleton width={360} height={14} />
      </div>
      <div className="kpis">
        {[0, 1, 2, 3].map((index) => (
          <Frame className="kpi" key={index}>
            <FramePanel className="kpi-panel">
              <Skeleton width={120} />
              <Skeleton width={70} height={28} />
              <Skeleton width="80%" />
            </FramePanel>
          </Frame>
        ))}
      </div>
      <div className="layout">
        <Frame className="card span-8">
          <FramePanel>
            <Skeleton height={260} />
          </FramePanel>
        </Frame>
        <Frame className="card span-4">
          <FramePanel style={{ display: "grid", gap: 14 }}>
            {[0, 1, 2, 3, 4].map((index) => (
              <Skeleton key={index} height={18} />
            ))}
          </FramePanel>
        </Frame>
      </div>
    </div>
  );
}


/** A compact select with a leading icon, styled like a button (ReUI's toolbar selects). */
export function SelectField({
  label,
  value,
  onChange,
  options,
  icon,
  size,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  icon?: ReactNode;
  size?: "sm" | "default";
}) {
  return (
    <Select items={options} value={value} onValueChange={(next) => next !== null && onChange(next)}>
      <SelectTrigger aria-label={label} size={size} className="select-field">
        {icon}
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Picks the window a card shows, in days. Device detail is kept 14 days, so device cards offer 7 and 14. */
export function PeriodSelect({
  value,
  onChange,
  label,
  options = periods,
}: {
  value: Period;
  onChange: (value: Period) => void;
  label: string;
  options?: readonly Period[];
}) {
  return (
    <SelectField
      label={label}
      value={String(value)}
      onChange={(next) => onChange(Number(next) as Period)}
      options={options.map((days) => ({ value: String(days), label: periodLabel(days) }))}
      icon={<CalendarIcon />}
    />
  );
}
