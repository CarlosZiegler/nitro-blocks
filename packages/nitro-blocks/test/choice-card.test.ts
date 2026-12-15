import { expect, test } from "bun:test";
import type { ActionDetails } from "../src/core";
import {
  choiceCardLabels,
  choiceContentSource,
  choiceItemAnatomy,
  choicePosition,
  choiceSpokenLabel,
  createChoiceCardStore,
  indicatorMotion,
  normalizeChoiceKeys,
  sameChoiceKeys,
  shouldHapticSelection,
  type ChoiceCardItem,
  type ChoiceCardOptions,
} from "../src/components/choice-card/primitive";

const items: ChoiceCardItem[] = [
  { value: "monthly", title: "Monthly", price: "$12", compareAt: "$15" },
  {
    value: "yearly",
    title: "Yearly",
    description: "Best for a full year",
    price: "$96",
    compareAt: "$144",
    badge: "Save 20%",
    detail: "Billed once a year.",
  },
  { value: "enterprise", title: "Enterprise", disabled: true },
];

function store(options: ChoiceCardOptions) {
  return createChoiceCardStore(() => options);
}

test("ChoiceCard normalizes keys and speaks the position in four locales", () => {
  expect(normalizeChoiceKeys(undefined, "single", items)).toEqual([]);
  expect(normalizeChoiceKeys(["missing", "yearly", "yearly", "monthly"], "single", items)).toEqual(["yearly"]);
  expect(normalizeChoiceKeys(["yearly", "monthly", "yearly"], "multiple", items)).toEqual(["yearly", "monthly"]);
  expect(sameChoiceKeys(["yearly"], ["yearly"])).toBe(true);
  expect(sameChoiceKeys(["yearly", "monthly"], ["monthly", "yearly"])).toBe(false);

  expect(choicePosition(1, 3, true, choiceCardLabels("en"))).toBe("1 of 3, selected");
  expect(choicePosition(2, 3, false, choiceCardLabels("en"))).toBe("2 of 3");
  expect(choicePosition(1, 3, true, choiceCardLabels("de"))).toBe("1 von 3, ausgewählt");
  expect(choicePosition(1, 3, true, choiceCardLabels("pt-BR"))).toBe("1 de 3, selecionado");
  expect(choicePosition(1, 3, true, choiceCardLabels("fr"))).toBe("1 sur 3, sélectionné");

  expect(choiceSpokenLabel(items[1]!, choiceCardLabels("en"))).toBe(
    "Yearly, was $144, now $96, Save 20%, Best for a full year",
  );
  expect(choiceSpokenLabel(items[1]!, choiceCardLabels("de"))).toContain("vorher $144, jetzt $96");
  expect(choiceSpokenLabel(items[1]!, choiceCardLabels("pt-BR"))).toContain("era $144, agora $96");
  expect(choiceSpokenLabel(items[1]!, choiceCardLabels("fr"))).toContain("était $144, maintenant $96");
  expect(choiceSpokenLabel({ ...items[0]!, label: "Monthly plan" }, choiceCardLabels("en"))).toBe("Monthly plan");
  expect(choiceItemAnatomy({
    parts: ["indicator", "title", "description", "price", "badge", "content"],
    looseCount: 0,
    detail: "Billed once a year.",
  })).toEqual({ custom: true, expanded: "part" });
  expect(choiceContentSource(false, "Billed once a year.")).toBe("detail");
  expect(choiceItemAnatomy({ parts: [], looseCount: 0, detail: "Billed once a year." })).toEqual({
    custom: false,
    expanded: "detail",
  });
  expect(choiceItemAnatomy({ parts: [], looseCount: 1, detail: "Billed once a year." })).toEqual({
    custom: false,
    expanded: "loose",
  });
  expect(choiceContentSource(true, "Billed once a year.")).toBe("children");
  expect(choiceItemAnatomy({ parts: ["title"], looseCount: 0 })).toEqual({ custom: true, expanded: "none" });
});

test("ChoiceCard keeps a single choice and toggles several", () => {
  const singleChanges: readonly string[][] = [];
  const single = store({
    items,
    selection: "single",
    defaultValue: ["missing", "monthly", "yearly"],
    onValueChange(next) {
      singleChanges.push(next);
    },
  });
  expect(single.get()).toEqual(["monthly"]);
  expect(single.toggle("monthly", "user")).toEqual({ status: "accepted", next: ["monthly"], changed: false });
  expect(singleChanges).toEqual([]);
  expect(single.select("yearly", "user").status).toBe("accepted");
  expect(single.get()).toEqual(["yearly"]);
  expect(single.select("enterprise", "agent").status).toBe("disabled");
  expect(single.select("missing", "api").status).toBe("unavailable");
  expect(single.get()).toEqual(["yearly"]);

  const many = store({ items, selection: "multiple", defaultValue: [] });
  expect(many.toggle("monthly", "user").next).toEqual(["monthly"]);
  expect(many.select("yearly", "api").next).toEqual(["monthly", "yearly"]);
  expect(many.toggle("monthly", "user").next).toEqual(["yearly"]);
  expect(many.actions.select("enterprise", "user")).toBe("disabled");
});

test("ChoiceCard refuses a prevented change and requests a controlled value the owner skips", () => {
  const refused = store({
    items,
    selection: "single",
    defaultValue: ["monthly"],
    onValueChange(_next, details: ActionDetails) {
      details.preventDefault();
    },
  });
  expect(refused.select("yearly", "user")).toMatchObject({ status: "refused", changed: true });
  expect(refused.get()).toEqual(["monthly"]);

  let value: readonly string[] = ["monthly"];
  const controlled = createChoiceCardStore(() => ({
    items,
    selection: "single",
    value,
    onValueChange(next) {
      value = next;
    },
  }));
  expect(controlled.select("yearly", "agent").status).toBe("accepted");
  expect(controlled.get()).toEqual(["yearly"]);

  const skipped = store({
    items,
    selection: "single",
    value: ["monthly"],
    onValueChange() {},
  });
  expect(skipped.select("yearly", "agent").status).toBe("requested");
  expect(skipped.get()).toEqual(["monthly"]);

  const locked = store({ items, selection: "single", disabled: true, defaultValue: [] });
  expect(locked.toggle("monthly", "user").status).toBe("disabled");
});

test("ChoiceCard haptics only a user change, and the check rests until it has been seen", () => {
  expect(shouldHapticSelection("user", "accepted", true)).toBe(true);
  expect(shouldHapticSelection("user", "requested", true)).toBe(true);
  expect(shouldHapticSelection("user", "accepted", false)).toBe(false);
  expect(shouldHapticSelection("user", "disabled", true)).toBe(false);
  expect(shouldHapticSelection("agent", "accepted", true)).toBe(false);
  expect(shouldHapticSelection("api", "accepted", true)).toBe(false);

  expect(indicatorMotion({ reduced: false, selected: true, seen: false })).toEqual({
    kind: "rest",
    opacity: 1,
    scale: 1,
  });
  expect(indicatorMotion({ reduced: true, selected: true, seen: true })).toEqual({
    kind: "rest",
    opacity: 1,
    scale: 1,
  });
  expect(indicatorMotion({ reduced: false, selected: true, seen: true })).toEqual({
    kind: "spring",
    opacity: 1,
    scale: 1,
    fromScale: 0.92,
  });
  expect(indicatorMotion({ reduced: false, selected: false, seen: true })).toEqual({
    kind: "fade",
    opacity: 0,
    scale: 1,
  });
});
