import {
  Toast,
  createToaster,
  toastPrimitive,
  useToastPart,
  type ToastRegionProps,
} from "../../src/components/toast";

const toaster = createToaster();
const api = toastPrimitive.createApi();

const customStyles = {
  item: ({ tokens, variant, state }) => ({
    layout: { paddingHorizontal: tokens.spacing.lg },
    style: {
      background:
        variant === "error"
          ? tokens.colors.danger
          : state.glass
            ? undefined
            : tokens.colors.overlay,
    },
  }),
  message: ({ tokens }) => ({
    text: { color: tokens.colors.foreground, fontSize: tokens.text.body.fontSize },
  }),
} satisfies ToastRegionProps["styles"];

<Toast.Region toaster={toaster} api={api} placement="bottom" styles={customStyles} />;

toaster.show({ message: "Saved", variant: "success" });
// @ts-expect-error Toast accepts only documented intents and legacy aliases.
toaster.show({ message: "Warn", variant: "critical" });

// @ts-expect-error Toast placement is top or bottom.
<Toast.Region toaster={toaster} placement="center" />;

// @ts-expect-error Styles keys must be valid Toast part names.
<Toast.Region toaster={toaster} styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useToastPart({ part: "message" }, "message");
  // @ts-expect-error Another family's part cannot attach to Toast.
  useToastPart({ part: "editor" }, "message");
}

// @ts-expect-error An action identifier must be a string.
api.current?.pressAction("draft", 7);
