import { fintechLanguage } from "../../native/fintech/locale";
import { formatMoney } from "../amount-field/money";
import type {
  ActivityRecord,
  ActivitySectionOrder,
} from "../../native/fintech/NativeActivityList.nitro";
import { activityLabels } from "./labels";
import type { ActivityItem, ActivitySection } from "./primitive";

export function createActivityData(input: readonly ActivitySection[], locale: string) {
  const index = new Map<string, ActivityItem>();
  const sectionIds = new Set<string>();
  const labels = activityLabels[fintechLanguage(locale)];
  const sections = input
    .filter((section) => {
      if (sectionIds.has(section.id))
        throw new Error(`Duplicate activity section ID: ${section.id}`);
      sectionIds.add(section.id);
      return section.items.length > 0;
    })
    .map((section) => ({
      id: section.id,
      label: section.label,
      rows: section.items.map((item) => {
        if (index.has(item.id)) throw new Error(`Duplicate activity item ID: ${item.id}`);
        index.set(item.id, item);
        return {
          id: item.id,
          title: item.title,
          logo: item.logo,
          logoUrl: item.logoUrl?.startsWith("https://") ? item.logoUrl : "",
          status: item.status ?? "",
          subtitle: item.statusLabel ?? (item.status ? labels[item.status] : ""),
          amount: formatMoney(item.amount, locale, true),
          secondaryAmount: item.secondaryAmount
            ? formatMoney(item.secondaryAmount, locale, true)
            : "",
          positive: item.amount.minorUnits > 0,
          cancelled: item.status === "cancelled",
        };
      }),
    }));
  return { sections, index };
}

export type ActivityData = ReturnType<typeof createActivityData>["sections"];

export function diffActivityData(previous: ActivityData, next: ActivityData) {
  const priorRows = new Map<string, ActivityRecord>();
  for (const section of previous) {
    for (const row of section.rows) priorRows.set(row.id, row);
  }
  const changes: ActivityRecord[] = [];
  let orderChanged = previous.length !== next.length;
  const first = next[0]?.rows[0];
  const fields = first ? (Object.keys(first) as (keyof ActivityRecord)[]) : [];

  next.forEach((section, sectionIndex) => {
    const former = previous[sectionIndex];
    if (
      former?.id !== section.id ||
      former.label !== section.label ||
      former.rows.length !== section.rows.length
    ) {
      orderChanged = true;
    }
    section.rows.forEach((row, index) => {
      if (former?.rows[index]?.id !== row.id) orderChanged = true;
      const prior = priorRows.get(row.id);
      priorRows.delete(row.id);
      if (!prior || fields.some((key) => row[key] !== prior[key])) changes.push(row);
    });
  });

  const order: ActivitySectionOrder[] | undefined = orderChanged
    ? next.map(({ id, label, rows }) => ({ id, label, rowIds: rows.map((row) => row.id) }))
    : undefined;
  return { order, changes, removals: Array.from(priorRows.keys()) };
}
