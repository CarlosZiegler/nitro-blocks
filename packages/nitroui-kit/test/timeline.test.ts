import { expect, test } from "bun:test";
import {
  checkMotion,
  completeStep,
  connectorFilled,
  connectorMotion,
  pulseActive,
  timelineItemAccessibility,
  timelineLabel,
  timelineLabels,
  timelineValue,
  type TimelineItem,
} from "../src/components/timeline/primitive";

const steps: TimelineItem[] = [
  { id: "placed", title: "Placed", time: "9:02 am", status: "done" },
  { id: "packed", title: "Packed", time: "11:40 am", status: "done" },
  { id: "delivery", title: "Out for delivery", time: "2:14 pm", status: "done" },
  { id: "nearby", title: "Nearby", time: "2:40 pm", status: "current" },
  { id: "arriving", title: "Arriving", status: "upcoming" },
];

test("Timeline speaks Step 3 of 5 in four locales", () => {
  expect(timelineLabel(timelineLabels("en"), 3, 5, "done", "2:14 pm")).toBe(
    "Step 3 of 5, completed, 2:14 pm",
  );
  expect(timelineLabel(timelineLabels("en"), 3, 5, "done")).toBe("Step 3 of 5, completed");
  expect(timelineLabel(timelineLabels("de"), 3, 5, "done", "2:14 pm")).toBe(
    "Schritt 3 von 5, abgeschlossen, 2:14 pm",
  );
  expect(timelineLabel(timelineLabels("pt-BR"), 3, 5, "done", "2:14 pm")).toBe(
    "Passo 3 de 5, concluído, 2:14 pm",
  );
  expect(timelineLabel(timelineLabels("fr"), 3, 5, "done", "2:14 pm")).toBe(
    "Étape 3 sur 5, terminé, 2:14 pm",
  );
  expect(timelineLabels("en").current).toBe("current");
  expect(timelineLabels("de").upcoming).toBe("ausstehend");
  expect(timelineLabels("pt-BR").failed).toBe("falhou");
  expect(timelineLabels("fr").current).toBe("en cours");
  expect(timelineLabel(
    timelineLabels("en"),
    2,
    3,
    "current",
    "2:14 pm",
    "Out for delivery",
    "Courier is close",
  )).toBe("Step 2 of 3, current, Out for delivery, Courier is close, 2:14 pm");
  expect(timelineLabel(
    timelineLabels("en"),
    2,
    3,
    "current",
    undefined,
    "Out for delivery",
    "Courier is close",
  )).toBe("Step 2 of 3, current, Out for delivery, Courier is close");
  expect(timelineLabel(
    timelineLabels("de"),
    2,
    3,
    "current",
    "14:14",
    "Unterwegs",
    "Der Bote ist nah",
  )).toBe("Schritt 2 von 3, aktuell, Unterwegs, Der Bote ist nah, 14:14");
  expect(timelineLabel(timelineLabels("en"), 1, 1, "done", "  9:02  ", "  ", " ")).toBe(
    "Step 1 of 1, completed, 9:02",
  );
  expect(timelineItemAccessibility(false).sentenceRole).toBeUndefined();
  expect(timelineItemAccessibility(true).sentenceRole).toBe("text");
});

test("Timeline value prefers the current step, then a failure, then completed ids", () => {
  expect(timelineValue(steps)).toBe("nearby");
  expect(timelineValue([
    { id: "paid", status: "done" },
    { id: "failed", status: "failed" },
  ])).toBe("failed");
  expect(timelineValue([
    { id: "placed", status: "done" },
    { id: "packed", status: "done" },
  ])).toBe("placed,packed");
  expect(connectorFilled("done")).toBe(true);
  expect(connectorFilled("current")).toBe(false);
  expect(pulseActive("current", false)).toBe(true);
  expect(pulseActive("current", true)).toBe(false);
  expect(pulseActive("upcoming", false)).toBe(false);
});

test("Timeline connector and check rest on first paint and move after a completion", () => {
  expect(connectorMotion({ reduced: false, filled: false, seen: true })).toEqual({ kind: "rest", scale: 0.2 });
  expect(connectorMotion({ reduced: false, filled: true, seen: false })).toEqual({ kind: "rest", scale: 1 });
  expect(connectorMotion({ reduced: true, filled: true, seen: true })).toEqual({ kind: "rest", scale: 1 });
  expect(connectorMotion({ reduced: false, filled: true, seen: true })).toEqual({ kind: "fill", from: 0.2, to: 1 });

  expect(checkMotion({ reduced: false, selected: true, seen: false })).toEqual({
    kind: "rest",
    opacity: 1,
    scale: 1,
  });
  expect(checkMotion({ reduced: false, selected: true, seen: true })).toEqual({
    kind: "spring",
    opacity: 1,
    scale: 1,
    fromScale: 0.92,
  });
  expect(checkMotion({ reduced: false, selected: false, seen: true })).toEqual({
    kind: "fade",
    opacity: 0,
    scale: 1,
  });
});

test("Timeline complete is quiet for an unknown or finished step and reports a new completion", () => {
  const calls: string[] = [];
  const options = {
    items: steps,
    onComplete(id: string) {
      calls.push(id);
    },
  };
  expect(completeStep(options, "missing", "agent")).toEqual({ status: "unavailable", completed: false });
  expect(completeStep(options, "delivery", "user")).toEqual({ status: "accepted", completed: false });
  expect(calls).toEqual([]);
  expect(completeStep(options, "nearby", "agent")).toEqual({ status: "accepted", completed: true });
  expect(calls).toEqual(["nearby"]);
  expect(completeStep({ items: steps }, "nearby", "api")).toEqual({ status: "unavailable", completed: false });
  expect(
    completeStep(
      {
        items: steps,
        onComplete(_id, details) {
          details.preventDefault();
        },
      },
      "nearby",
      "user",
    ),
  ).toEqual({ status: "refused", completed: false });
});
