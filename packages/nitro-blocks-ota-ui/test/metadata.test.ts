import { expect, test } from "bun:test";
import { manualCheckAnnouncement } from "../src/announcements";
import { otaUpdateLabelExamples } from "../src/labels";
import type { OtaUiEvent } from "../src/machine";
import { readRelease } from "../src/release";
import { rollbackNotice, statusIcon, statusText } from "../src/presentation";

test("sanitizes signed release text and bounds and deduplicates entries before rendering", () => {
  const long = "😀".repeat(320);
  const release = readRelease({
    updateId: "test-update",
    sequence: 1,
    metadataJson: JSON.stringify({
      version: "1.\u034f2",
      message: "Avail\u202eable\u2067 now",
      changelog: { fixes: ["\u200b\u2066", "Re\u200dpair", "Repair", long, long + "more"] },
    }),
  });
  expect(release).toMatchObject({
    version: "1.2",
    message: "Available now",
    changelog: { fixes: ["Repair", "😀".repeat(300)] },
  });
});

test("announces manual check failures, restrictions and up-to-date outcomes", () => {
  const labels = otaUpdateLabelExamples.en;
  const event: OtaUiEvent = {
    action: "check",
    outcome: "failed",
    reason: "manual",
    source: "user",
  };
  expect(manualCheckAnnouncement(event, "error", labels)).toBe(labels.states.error);
  expect(
    manualCheckAnnouncement(
      { ...event, outcome: "deferred", restriction: "lowPower" },
      "available",
      labels,
    ),
  ).toBe(labels.restrictions.lowPower);
  expect(
    manualCheckAnnouncement(
      { ...event, outcome: "succeeded", reason: "retry", source: "agent" },
      "upToDate",
      labels,
    ),
  ).toBe(labels.states.upToDate);
  expect(
    manualCheckAnnouncement({ ...event, outcome: "succeeded" }, "available", labels),
  ).toBeUndefined();
  expect(
    manualCheckAnnouncement({ ...event, reason: "foreground" }, "available", labels),
  ).toBeUndefined();
  expect(
    manualCheckAnnouncement({ ...event, action: "download" }, "error", labels),
  ).toBeUndefined();
});

test("presents a verified rollback without overriding retry or policy status", () => {
  const update = readRelease({ updateId: "rollback", sequence: 2, rollbackTo: "embedded" });
  const state = { update, critical: false, dismissed: false };
  for (const labels of Object.values(otaUpdateLabelExamples)) {
    const available = { ...state, labels, phase: "available" as const };
    expect(statusText(available)).toBe(labels.rollback?.available);
    expect(statusText({ ...available, phase: "ready" })).toBe(labels.rollback?.ready);
    expect(rollbackNotice(available)).toBe(labels.rollback?.description);
    expect(statusIcon(available).tint).toBe("warning");
    expect(statusText({ ...available, restriction: "lowPower" })).toBe(labels.restrictions.lowPower);
    expect(statusText({ ...available, phase: "error" })).toBe(labels.states.error);
    expect(statusIcon({ ...available, phase: "error" }).tint).toBe("danger");
    expect(statusText({ ...available, labels: { ...labels, rollback: undefined } })).toBe(
      labels.states.available,
    );
  }
});
