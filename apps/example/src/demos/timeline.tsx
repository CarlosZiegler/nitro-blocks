import { useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import {
  Timeline,
  timelineLabel,
  timelineLabels,
  timelinePrimitive,
  type TimelineItem,
  type TimelineLocale,
} from "nitro-blocks/timeline";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleDescription: "Track a delivery. The current step pulses; Mark arrived fills the connector and pops the check.",
    delivery: "Delivery",
    placed: "Placed",
    packed: "Packed",
    out: "Out for delivery",
    nearby: "Nearby",
    arrived: "Arrived",
    placedTime: "9:02 am",
    packedTime: "11:40 am",
    outTime: "2:14 pm",
    nearbyTime: "2:40 pm",
    mark: "Mark arrived",
    variantsTitle: "Variants",
    variantsDescription: "The horizontal orientation, for a row of milestones.",
    milestones: "Milestones",
    statesTitle: "States",
    statesDescription: "A step that failed, with its reason, before an upcoming one.",
    payment: "Payment",
    paymentDetail: "The card was declined.",
    receipt: "Receipt",
    a11yTitle: "Accessibility & i18n",
    a11yDescription: "Each step is read as one element, shown here in four locales. The time is the caller's formatted string.",
  },
});

const locales: TimelineLocale[] = ["en", "de", "pt-BR", "fr"];

export default function TimelineDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [steps, setSteps] = useState<TimelineItem[]>(() => [
    { id: "placed", title: s.placed, time: s.placedTime, status: "done" },
    { id: "packed", title: s.packed, time: s.packedTime, status: "done" },
    { id: "delivery", title: s.out, time: s.outTime, status: "done" },
    { id: "nearby", title: s.nearby, time: s.nearbyTime, status: "current" },
    { id: "arrived", title: s.arrived, status: "upcoming" },
  ]);
  const [api] = useState(timelinePrimitive.createApi);
  const current = steps.find((step) => step.status === "current");
  const failed = useMemo<TimelineItem[]>(
    () => [
      { id: "payment", title: s.payment, description: s.paymentDetail, status: "failed" },
      { id: "receipt", title: s.receipt, status: "upcoming" },
    ],
    [s],
  );
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={s.exampleTitle} description={s.exampleDescription}>
        <Timeline.Root
          label={s.delivery}
          items={steps}
          api={api}
          onComplete={(id) => {
            setSteps((previous) => {
              const index = previous.findIndex((step) => step.id === id);
              return previous.map((step, stepIndex) => {
                if (stepIndex === index) return { ...step, status: "done" };
                if (stepIndex === index + 1 && step.status === "upcoming") return { ...step, status: "current" };
                return step;
              });
            });
          }}
        />
        <Button.Root
          label={s.mark}
          haptic="none"
          disabled={current === undefined}
          onPress={() => {
            if (current) api.current?.complete(current.id, "user");
          }}
        />
      </DemoSection>

      <DemoSection title={s.variantsTitle} description={s.variantsDescription}>
        <Timeline.Root label={s.milestones} orientation="horizontal" items={steps} />
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <Timeline.Root label={s.payment} items={failed} />
      </DemoSection>

      <DemoSection title={s.a11yTitle} description={s.a11yDescription}>
        {locales.map((locale) => (
          <Text key={locale} {...muted}>
            {locale}: {timelineLabel(timelineLabels(locale), 3, 5, "done", s.outTime)}
          </Text>
        ))}
      </DemoSection>
    </DemoPage>
  );
}
