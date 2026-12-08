import {
  TextArea,
  textAreaPrimitive,
  useTextAreaPart,
  type TextAreaProps,
} from "../../src/components/text-area";

const customStyles = {
  counter: ({ tokens, variant, size, state }) => ({
    layout: { alignSelf: variant === "filled" ? "flex-end" : "flex-start" },
    style: { opacity: state.full ? 1 : 0.8 },
    text: { color: tokens.colors.muted, fontSize: size === "lg" ? 15 : 13 },
  }),
} satisfies TextAreaProps["styles"];

const api = textAreaPrimitive.createApi();
api.current?.setValue("First line\nSecond line", "api");

<TextArea.Root
  label="Notes"
  resize="growing"
  minRows={2}
  maxRows={6}
  maxLength={280}
  counterLabel={(count, limit) => `${count} of ${limit} characters`}
  api={api}
  styles={customStyles}
>
  <TextArea.Label />
  <TextArea.Editor part="editor" />
  <TextArea.Counter />
</TextArea.Root>;

// @ts-expect-error A text area needs a label for its accessible name.
<TextArea.Root placeholder="Notes" />;
// @ts-expect-error Resize mode is separate from the field appearance.
<TextArea.Root label="Notes" variant="growing" />;
// @ts-expect-error A multiline editor inserts a line break instead of submitting.
<TextArea.Root label="Notes" onSubmit={() => {}} />;
// @ts-expect-error Styles use the same named parts.
<TextArea.Root label="Notes" styles={{ clear: () => ({}) }} />;
// @ts-expect-error The controller has no submit action.
api.current?.submit();

function CustomPart() {
  useTextAreaPart({ part: "counter" }, "label");
  // @ts-expect-error Another family's part cannot attach.
  useTextAreaPart({ part: "clear" }, "label");
}
