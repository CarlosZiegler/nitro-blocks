import { expect, test } from "bun:test";
import { textFieldPartText } from "../src/components/text-field/primitive";
import type { ActionSource } from "../src/core";
import { nativeLineOptions } from "../src/native/editing/line-editor-options";
import {
  createTextModel,
  errorAnnouncement,
  fitsText,
  ownerDecision,
  spokenText,
  type EditorHandle,
  type TextOptions,
} from "../src/native/editing/text-model";

test("the native editor receives configuration without controlled values or owner callbacks", () => {
  const common = { label: "Email", keyboard: "email" as const, maxLength: 24 };
  const onValueChange = () => {};
  const first = nativeLineOptions({ ...common, value: "draft", onValueChange });
  const second = nativeLineOptions({ ...common, value: "final", onValueChange: () => {} });
  expect(first).toMatchObject(common);
  expect(first).toEqual(second);
  expect(first).not.toHaveProperty("value");
  expect(first).not.toHaveProperty("onValueChange");
});

test("clearing the error part falls back to the root text even while its old copy is still spoken", () => {
  const shown = { error: "Custom error" };
  expect(spokenText({}, shown).error).toBe("Custom error");
  expect(textFieldPartText(undefined, undefined)).toBeUndefined();
  expect(textFieldPartText("Root error", undefined)).toBe("Root error");
  expect(textFieldPartText("Root error", "")).toBe("");
  expect(textFieldPartText("Root error", shown.error)).toBe("Custom error");
});

function mount(initial: TextOptions, editor: EditorHandle | null = null) {
  let options = initial;
  let reconciles = 0;
  const model = createTextModel(
    () => options,
    false,
    () => editor,
    () => {
      reconciles += 1;
    },
  );
  return {
    model,
    update(next: TextOptions) {
      options = next;
    },
    reconciles: () => reconciles,
  };
}

test("an uncontrolled text field applies edits from every source and reports the source", () => {
  const sources: ActionSource[] = [];
  const field = mount({
    defaultValue: "Amara",
    onValueChange: (_, details) => sources.push(details.source),
  });
  expect(field.model.get()).toBe("Amara");
  expect(field.model.actions.setValue("Amara L", "user")).toBe("accepted");
  expect(field.model.actions.setValue("Amara Linden", "agent")).toBe("accepted");
  expect(field.model.actions.clear()).toBe("accepted");
  expect(field.model.get()).toBe("");
  expect(sources).toEqual(["user", "agent", "api"]);
});

test("a controlled text field requests a change and keeps the value its owner holds", () => {
  const requested: string[] = [];
  const owner: TextOptions = { value: "draft", onValueChange: (value) => requested.push(value) };
  const field = mount(owner);
  expect(field.model.actions.setValue("final", "agent")).toBe("requested");
  expect(field.model.get()).toBe("draft");
  field.update({ ...owner, value: "final" });
  expect(field.model.get()).toBe("final");
  expect(field.model.actions.setValue("final", "agent")).toBe("accepted");
  expect(requested).toEqual(["final"]);
});

test("a cancelled edit is refused and the editor is asked to return to the kept value", () => {
  const field = mount({
    defaultValue: "kept",
    onValueChange: (_, details) => details.preventDefault(),
  });
  expect(field.model.actions.setValue("typed", "user")).toBe("refused");
  expect(field.model.get()).toBe("kept");
  expect(field.reconciles()).toBe(1);
});

test("a disabled text field refuses edits, clearing, focus and submit without calling its owner", () => {
  const fail = () => {
    throw new Error("Unexpected callback");
  };
  const editor = { setValue: fail, focus: fail, blur: () => true };
  const field = mount(
    { defaultValue: "locked", disabled: true, onValueChange: fail, onSubmit: fail },
    editor,
  );
  expect(field.model.actions.setValue("open", "agent")).toBe("disabled");
  expect(field.model.actions.clear("user")).toBe("disabled");
  expect(field.model.actions.focus("agent")).toBe("disabled");
  expect(field.model.actions.submit("agent")).toBe("disabled");
  expect(field.model.get()).toBe("locked");
});

test("a single-line field refuses line breaks and text beyond its limit", () => {
  const field = mount({ maxLength: 5 });
  expect(field.model.actions.setValue("one\ntwo", "agent")).toBe("refused");
  expect(field.model.actions.setValue("123456", "api")).toBe("refused");
  expect(field.model.actions.setValue("12345", "api")).toBe("accepted");
  expect(fitsText("one\ntwo", undefined, true)).toBe(true);
  expect(fitsText("\u{1F600}", 1, false)).toBe(false);
});

test("submit is available only when configured and delivers the current value once", () => {
  expect(mount({}).model.actions.submit("user")).toBe("unavailable");
  const submitted: [string, ActionSource][] = [];
  const field = mount({
    defaultValue: "query",
    onSubmit: (value, details) => submitted.push([value, details.source]),
  });
  expect(field.model.actions.submit("agent")).toBe("accepted");
  expect(submitted).toEqual([["query", "agent"]]);
  const refusing = mount({ onSubmit: (_, details) => details.preventDefault() });
  expect(refusing.model.actions.submit()).toBe("refused");
});

test("focus reports whether the native editor took it", () => {
  let focusable = false;
  const editor = { setValue() {}, focus: () => focusable, blur: () => true };
  expect(mount({}).model.actions.focus()).toBe("unavailable");
  const field = mount({}, editor);
  expect(field.model.actions.focus("agent")).toBe("unavailable");
  focusable = true;
  expect(field.model.actions.focus("agent")).toBe("accepted");
  expect(field.model.actions.blur()).toBe("accepted");
});

test("an error is announced when it appears or changes, never when it clears or repeats", () => {
  expect(errorAnnouncement(undefined, "Enter an email")).toBe("Enter an email");
  expect(errorAnnouncement("Enter an email", "Enter a valid email")).toBe("Enter a valid email");
  expect(errorAnnouncement("Enter an email", "Enter an email")).toBeUndefined();
  expect(errorAnnouncement("Enter an email", undefined)).toBeUndefined();
  expect(errorAnnouncement(undefined, "")).toBeUndefined();
});

test("an owner accepts by committing the request or its own version, and refuses by keeping the old value", () => {
  expect(ownerDecision("ada", "", "ada")).toBe("accepted");
  expect(ownerDecision("ada", "", "ADA")).toBe("accepted");
  expect(ownerDecision("ada", "", "")).toBe("refused");
  expect(ownerDecision("same", "same", "same")).toBe("accepted");
});

test("a value over its limit can still be edited, as long as it does not grow", () => {
  const field = mount({ defaultValue: "1234567", maxLength: 5 });
  expect(field.model.actions.setValue("12345678", "user")).toBe("refused");
  expect(field.model.actions.setValue("7654321", "user")).toBe("accepted");
  expect(field.model.actions.setValue("123456", "user")).toBe("accepted");
  expect(field.model.actions.setValue("1234567", "user")).toBe("refused");
  expect(field.model.actions.setValue("1234", "user")).toBe("accepted");
  expect(field.model.actions.setValue("123456", "user")).toBe("refused");
  expect(fitsText("123456", 5, false)).toBe(false);
});

test("the editor speaks the hint and error its parts show, before the root's own", () => {
  const root = { hint: "Used for sign-in.", error: undefined };
  expect(spokenText(root, {})).toEqual({ hint: "Used for sign-in.", error: undefined });
  expect(spokenText(root, { error: "Enter a valid email" })).toEqual({
    hint: "Used for sign-in.",
    error: "Enter a valid email",
  });
  expect(spokenText(root, { hint: "Work address" }).hint).toBe("Work address");
  expect(spokenText({ error: "Required" }, { error: undefined }).error).toBe("Required");
});

test("one settled edit commits once with its source even if the native event repeats", () => {
  const commits: [string, ActionSource][] = [];
  const field = mount({
    onValueCommit: (value, details) => commits.push([value, details.source]),
  });
  expect(field.model.actions.setValue("Ada", "user")).toBe("accepted");
  expect(field.model.actions.setValue("Ada", "user")).toBe("accepted");
  field.model.reconcile();
  expect(commits).toEqual([["Ada", "user"]]);
});
