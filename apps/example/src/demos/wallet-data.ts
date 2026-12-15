import type { ActivitySection } from "nitro-blocks/activity-list";
import type { Money } from "nitro-blocks/amount-field";

export const dollars = (minorUnits: number): Money => ({ currency: "USD", minorUnits });
export const euros = (minorUnits: number): Money => ({ currency: "EUR", minorUnits });

export function walletActivity(labels: {
  today: string;
  yesterday: string;
  bakery: string;
  deposit: string;
  exchange: string;
  transit: string;
  pending: string;
  cancelled: string;
}): readonly ActivitySection[] {
  return [
    {
      id: "today",
      label: labels.today,
      items: [
        {
          id: "bakery",
          title: labels.bakery,
          logo: "B",
          amount: dollars(-1860),
          status: "completed",
        },
        {
          id: "deposit",
          title: labels.deposit,
          logo: "↓",
          amount: dollars(150000),
          status: "completed",
        },
      ],
    },
    {
      id: "yesterday",
      label: labels.yesterday,
      items: [
        {
          id: "exchange",
          title: labels.exchange,
          logo: "⇄",
          amount: dollars(-20000),
          secondaryAmount: euros(17240),
          status: "pending",
          statusLabel: labels.pending,
        },
        {
          id: "transit",
          title: labels.transit,
          logo: "T",
          amount: dollars(-350),
          status: "cancelled",
          statusLabel: labels.cancelled,
        },
      ],
    },
  ];
}
