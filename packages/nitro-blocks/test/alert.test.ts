import { expect, test } from "bun:test";
import {
  alertFallbackGlyph,
  alertSymbol,
  closeAlert,
  readAlertOpen,
  shouldAnnounceAlert,
  shouldImpactOnAlertClose,
} from "../src/components/alert/primitive";

test("only an accepted close from a touch qualifies for a light impact", () => {
  expect(shouldImpactOnAlertClose(true, "accepted")).toBe(true);
  expect(shouldImpactOnAlertClose(false, "accepted")).toBe(false);
  expect(shouldImpactOnAlertClose(true, "requested")).toBe(false);
  expect(shouldImpactOnAlertClose(true, "refused")).toBe(false);
  expect(shouldImpactOnAlertClose(true, "disabled")).toBe(false);
  expect(shouldImpactOnAlertClose(true, "unavailable")).toBe(false);
});

test("alert dismiss refuses a closed or prevented close and commits once", () => {
  let open = true;
  let commits = 0;
  const sources: string[] = [];

  const dismiss = (source: "user" | "agent" | "api", prevent = false) =>
    closeAlert({
      open,
      controlled: false,
      source,
      onClose: (details) => {
        sources.push(details.source);
        if (prevent) details.preventDefault();
      },
      commit: () => {
        commits += 1;
        open = false;
      },
    });

  expect(dismiss("user", true)).toBe("refused");
  expect(open).toBe(true);
  expect(commits).toBe(0);

  expect(dismiss("agent")).toBe("accepted");
  expect(dismiss("api")).toBe("disabled");
  expect(commits).toBe(1);
  expect(sources).toEqual(["user", "agent"]);
});

test("alert dismiss of a controlled value waits for the owner", () => {
  let committed = false;
  expect(
    closeAlert({
      open: true,
      controlled: true,
      source: "api",
      onClose: () => {},
      commit: () => {
        committed = true;
      },
    }),
  ).toBe("requested");
  expect(committed).toBe(false);
  expect(
    closeAlert({ open: false, controlled: true, source: "user", commit: () => {} }),
  ).toBe("disabled");
});

test("a controlled alert renders the current open prop, not the previously stored value", () => {
  expect(readAlertOpen(false, true)).toBe(false);
  expect(readAlertOpen(true, false)).toBe(true);
  expect(readAlertOpen(undefined, true)).toBe(true);
  expect(readAlertOpen(undefined, false)).toBe(false);
});

test("alert glyphs stay visible where SF Symbols are unavailable", () => {
  expect(alertFallbackGlyph("xmark")).toBe("×");
  expect(alertFallbackGlyph(alertSymbol("default"))).toBe("i");
  expect(alertFallbackGlyph(alertSymbol("success"))).toBe("✓");
  expect(alertFallbackGlyph(alertSymbol("warning"))).toBe("!");
  expect(alertFallbackGlyph(alertSymbol("danger"))).toBe("!");
  expect(alertFallbackGlyph(alertSymbol("accent"))).toBe("✦");
});

test("a live alert is announced once per appearance", () => {
  expect(shouldAnnounceAlert(true, true, false)).toBe(true);
  expect(shouldAnnounceAlert(true, true, true)).toBe(false);
  expect(shouldAnnounceAlert(false, true, false)).toBe(false);
  expect(shouldAnnounceAlert(true, false, false)).toBe(false);
  expect(alertSymbol("success")).toBe("checkmark.circle.fill");
  expect(alertSymbol("default")).toBe("info.circle.fill");
});
