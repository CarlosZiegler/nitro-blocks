import { useReducedMotion } from "motion/react";
import { curveMonotoneX } from "d3-shape";
import { useMemo, type ReactNode } from "react";
import { ChevronDownIcon } from "./icons.tsx";
import { Button } from "./reui/button.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./reui/collapsible.tsx";
import { Area } from "./charts/area.tsx";
import { AreaChart } from "./charts/area-chart.tsx";
import { Bar } from "./charts/bar.tsx";
import { BarChart } from "./charts/bar-chart.tsx";
import { BarXAxis } from "./charts/bar-x-axis.tsx";
import { FunnelChart, type FunnelStage } from "./charts/funnel-chart.tsx";
import { Grid } from "./charts/grid.tsx";
import { Line } from "./charts/line.tsx";
import { LineChart } from "./charts/line-chart.tsx";
import { AreaSparkline, BarSparkline, LineSparkline } from "./charts/sparkline.tsx";
import { ChartTooltip } from "./charts/tooltip/index.ts";
import { XAxis } from "./charts/x-axis.tsx";
import { YAxis } from "./charts/y-axis.tsx";

/**
 * Nitro Cloud's chart vocabulary on top of the Bklit UI components (src/components/charts, MIT).
 * Colors come from the --viz-* tokens; every chart has a legend for two or more series, a
 * tooltip, an empty state, a data table for screen readers and no animation under Reduce Motion.
 */

const copy = { showData: "Show data" } as const;

export interface Series {
  key: string;
  label: string;
  color: string;
  /** Line-only series inside an area chart, or a muted reference line. */
  kind?: "area" | "line";
}

type Row = { day: string } & Record<string, number | string | null>;

const dayFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const timeFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});
/** Rows carry a UTC day (`YYYY-MM-DD`, plotted at noon) or a full ISO timestamp. */
const toDate = (day: string) => new Date(day.length === 10 ? `${day}T12:00:00Z` : day);
export const shortDay = (day: string) =>
  day.length === 10 ? dayFormat.format(toDate(day)) : `${timeFormat.format(toDate(day))} UTC`;

function useEnterDuration(): number {
  return useReducedMotion() ? 0 : 900;
}

export function Legend({
  series,
  values,
}: {
  series: Series[];
  values?: Record<string, ReactNode>;
}) {
  return (
    <ul className="chart-legend">
      {series.map((entry) => (
        <li key={entry.key}>
          <span
            className="swatch"
            data-shape={entry.kind === "line" ? "line" : undefined}
            style={{ ["--swatch" as string]: entry.color }}
          />
          {entry.label}
          {values?.[entry.key] !== undefined ? <strong>{values[entry.key]}</strong> : null}
        </li>
      ))}
    </ul>
  );
}

/** The chart's numbers as a table, collapsed under the chart; the accessible reading of it. */
function ChartData({
  caption,
  rows,
  series,
  format,
}: {
  caption: string;
  rows: Row[];
  series: Series[];
  format: (value: number) => string;
}) {
  return (
    <Collapsible className="chart-table">
      <CollapsibleTrigger render={<Button type="button" variant="ghost" size="xs" />}>
        <ChevronDownIcon />
        {copy.showData}
      </CollapsibleTrigger>
      <CollapsibleContent className="table-scroll">
        <table>
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              <th>{rows[0]?.day.length === 10 ? "Day" : "Started"}</th>
              {series.map((entry) => (
                <th className="num" key={entry.key}>
                  {entry.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((row) => (
              <tr key={row.day}>
                <td>{shortDay(row.day)}</td>
                {series.map((entry) => {
                  const value = row[entry.key];
                  return (
                    <td className="num" key={entry.key}>
                      {typeof value === "number" ? format(value) : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ChartEmpty({ children, height }: { children: ReactNode; height: number }) {
  return (
    <div className="chart-empty" style={{ minHeight: height }}>
      {children}
    </div>
  );
}

const plain = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const defaultFormat = (value: number) => plain.format(value);

/**
 * Daily values over time as areas or lines. `null` values (no data that day) render as zero in
 * the plot and as a dash in the table.
 */
export function TimeSeriesChart({
  rows,
  series,
  caption,
  empty,
  format = defaultFormat,
  height = 240,
  legend = series.length > 1,
  legendValues,
  tickFormat,
}: {
  rows: Row[];
  series: Series[];
  caption: string;
  empty: ReactNode;
  format?: (value: number) => string;
  height?: number;
  legend?: boolean;
  legendValues?: Record<string, ReactNode>;
  /** Shorter labels for the y-axis ticks; defaults to `format`. */
  tickFormat?: (value: number) => string;
}) {
  const duration = useEnterDuration();
  const data = useMemo(
    () =>
      rows.map((row) => {
        const point: Record<string, unknown> = { date: toDate(row.day) };
        for (const entry of series)
          point[entry.key] = typeof row[entry.key] === "number" ? row[entry.key] : 0;
        return point;
      }),
    [rows, series],
  );
  const hasData = rows.some((row) =>
    series.some((entry) => typeof row[entry.key] === "number" && (row[entry.key] as number) > 0),
  );
  const tooltipRows = (point: Record<string, unknown>) =>
    series.map((entry) => ({
      color: entry.color,
      label: entry.label,
      value: format(Number(point[entry.key] ?? 0)),
    }));
  const areas = series.some((entry) => entry.kind !== "line");
  // The zero tick would sit on top of the first date label.
  const axisFormat = (value: number) => (value === 0 ? "" : (tickFormat ?? format)(value));
  const margin = { top: 12, right: 12, bottom: 28, left: 52 };
  return (
    <figure className="chart" style={{ margin: 0 }}>
      {legend ? <Legend series={series} values={legendValues} /> : null}
      {!hasData ? (
        <ChartEmpty height={height}>{empty}</ChartEmpty>
      ) : (
        <div style={{ height }} aria-hidden="true">
          {areas ? (
            <AreaChart
              data={data}
              className="chart-box"
              margin={margin}
              animationDuration={duration}
            >
              <Grid horizontal numTicksRows={4} />
              {series.map((entry) =>
                entry.kind === "line" ? (
                  <Area
                    key={entry.key}
                    dataKey={entry.key}
                    fill={entry.color}
                    stroke={entry.color}
                    fillOpacity={0}
                    strokeWidth={1.75}
                    curve={curveMonotoneX}
                  />
                ) : (
                  <Area
                    key={entry.key}
                    dataKey={entry.key}
                    fill={entry.color}
                    stroke={entry.color}
                    fillOpacity={0.22}
                    strokeWidth={2}
                    curve={curveMonotoneX}
                  />
                ),
              )}
              <YAxis numTicks={4} formatValue={axisFormat} />
              <XAxis numTicks={6} />
              <ChartTooltip rows={tooltipRows} showDatePill={false} />
            </AreaChart>
          ) : (
            <LineChart
              data={data}
              className="chart-box"
              margin={margin}
              animationDuration={duration}
            >
              <Grid horizontal numTicksRows={4} />
              {series.map((entry) => (
                <Line
                  key={entry.key}
                  dataKey={entry.key}
                  stroke={entry.color}
                  strokeWidth={2}
                  curve={curveMonotoneX}
                  fadeEdges={false}
                />
              ))}
              <YAxis numTicks={4} formatValue={axisFormat} />
              <XAxis numTicks={6} />
              <ChartTooltip rows={tooltipRows} showDatePill={false} />
            </LineChart>
          )}
        </div>
      )}
      <figcaption className="visually-hidden">{caption}</figcaption>
      {hasData ? <ChartData caption={caption} rows={rows} series={series} format={format} /> : null}
    </figure>
  );
}

/** Counts per day as bars, stacked when there are several series. */
export function DailyBars({
  rows,
  series,
  caption,
  empty,
  format = defaultFormat,
  height = 220,
  legendValues,
  counts = false,
}: {
  rows: Row[];
  series: Series[];
  caption: string;
  empty: ReactNode;
  format?: (value: number) => string;
  height?: number;
  legendValues?: Record<string, ReactNode>;
  /** Whole-number values (build attempts): the axis labels only whole numbers. */
  counts?: boolean;
}) {
  const duration = useEnterDuration();
  const data = useMemo(
    () =>
      rows.map((row) => {
        const point: Record<string, unknown> = { name: shortDay(row.day) };
        for (const entry of series)
          point[entry.key] = typeof row[entry.key] === "number" ? row[entry.key] : 0;
        return point;
      }),
    [rows, series],
  );
  const hasData = rows.some((row) =>
    series.some((entry) => typeof row[entry.key] === "number" && (row[entry.key] as number) > 0),
  );
  return (
    <figure className="chart" style={{ margin: 0 }}>
      {series.length > 1 ? <Legend series={series} values={legendValues} /> : null}
      {!hasData ? (
        <ChartEmpty height={height}>{empty}</ChartEmpty>
      ) : (
        <div style={{ height }} aria-hidden="true">
          <BarChart
            data={data}
            xDataKey="name"
            stacked={series.length > 1}
            stackGap={2}
            barGap={0.28}
            className="chart-box"
            margin={{ top: 12, right: 8, bottom: 28, left: 40 }}
            animationDuration={duration}
          >
            <Grid horizontal numTicksRows={4} />
            <YAxis
              numTicks={4}
              formatValue={(value) => (value === 0 || (counts && !Number.isInteger(value)) ? "" : format(value))}
            />
            {series.map((entry) => (
              <Bar
                key={entry.key}
                dataKey={entry.key}
                fill={entry.color}
                stroke={entry.color}
                lineCap={3}
                fadedOpacity={0.45}
              />
            ))}
            <BarXAxis maxLabels={6} />
            <ChartTooltip
              rows={(point) =>
                series.map((entry) => ({
                  color: entry.color,
                  label: entry.label,
                  value: format(Number(point[entry.key] ?? 0)),
                }))
              }
            />
          </BarChart>
        </div>
      )}
      <figcaption className="visually-hidden">{caption}</figcaption>
      {hasData ? <ChartData caption={caption} rows={rows} series={series} format={format} /> : null}
    </figure>
  );
}

/** A small trend without axes for metric strips. Decorative: the number beside it carries the value. */
export function Spark({
  values,
  kind = "area",
  color = "var(--viz-1)",
  height = 36,
}: {
  values: number[];
  kind?: "area" | "line" | "bar";
  color?: string;
  height?: number;
}) {
  const reduced = useReducedMotion();
  const data = useMemo(() => values.map((value, index) => ({ index, value })), [values]);
  if (values.length < 2 || values.every((value) => value === 0))
    return <div style={{ height }} aria-hidden="true" />;
  const common = {
    data,
    dataKey: "value" as const,
    height,
    color,
    animate: !reduced,
    interactive: false,
    padding: 3,
  };
  return (
    <div aria-hidden="true" style={{ height }}>
      {kind === "bar" ? (
        <BarSparkline {...common} barGap={2} barRadius={1.5} />
      ) : kind === "line" ? (
        <LineSparkline {...common} strokeWidth={1.75} endDot />
      ) : (
        <AreaSparkline {...common} strokeWidth={1.75} fillOpacity={0.22} />
      )}
    </div>
  );
}

/** Ordered stages of one flow (offered → staged → executed → confirmed). */
export function Funnel({ stages, caption, empty }: { stages: FunnelStage[]; caption: string; empty: string }) {
  const reduced = useReducedMotion();
  if (stages.every((stage) => stage.value === 0)) {
    return <ChartEmpty height={180}>{empty}</ChartEmpty>;
  }
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div aria-hidden="true">
        <FunnelChart
          data={stages}
          color="var(--viz-1)"
          layers={3}
          gap={3}
          edges="curved"
          style={{ aspectRatio: "2.4 / 1", width: "100%" }}
          staggerDelay={reduced ? 0 : 0.1}
          enterTransition={reduced ? { duration: 0 } : undefined}
          grid={{ bands: true, bandColor: "var(--paper-2)", lines: true, lineColor: "var(--rule)" }}
        />
      </div>
      <figcaption className="visually-hidden">{caption}</figcaption>
      <Collapsible className="chart-table">
        <CollapsibleTrigger render={<Button type="button" variant="ghost" size="xs" />}>
          <ChevronDownIcon />
          {copy.showData}
        </CollapsibleTrigger>
        <CollapsibleContent className="table-scroll">
          <table>
            <caption className="visually-hidden">{caption}</caption>
            <thead>
              <tr>
                <th>Stage</th>
                <th className="num">Count</th>
              </tr>
            </thead>
            <tbody>
              {stages.map((stage) => (
                <tr key={stage.label}>
                  <td>{stage.label}</td>
                  <td className="num">{plain.format(stage.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CollapsibleContent>
      </Collapsible>
    </figure>
  );
}
