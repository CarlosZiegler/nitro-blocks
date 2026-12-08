import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeTextEditor } from "./NativeTextEditor.nitro";

export type TextKeyboard = "default" | "email" | "number" | "decimal" | "phone" | "url";
export type TextContentType =
  | "username"
  | "email"
  | "name"
  | "given-name"
  | "family-name"
  | "organization"
  | "tel"
  | "street-address"
  | "postal-code"
  | "one-time-code"
  | "url";
export type TextCapitalization = "none" | "words" | "sentences" | "characters";
export type TextReturnKey = "default" | "done" | "next" | "go" | "search" | "send";

type TextEditorProps = Omit<SharedViewProps, "children"> & {
  label: string;
  presentation?: "search" | "code";
  onSelectionChange?: (start: number) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
  disabled: boolean;
  keyboard?: TextKeyboard;
  contentType?: TextContentType;
  autocapitalize?: TextCapitalization;
  autocorrect?: boolean;
  returnKey?: TextReturnKey;
  maxLength?: number;
  textColor?: ColorValue;
  placeholderColor?: ColorValue;
  fontSize?: number;
  fontAsset?: string;
  fontWeight?: string;
  onEdit: (value: string) => void;
  onSubmit: () => void;
  onFocusChange: (focused: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitTextEditor: { view: NativeTextEditor; props: TextEditorProps };
  }
}

export const TextEditor = registerView("KitTextEditor", () => new NativeTextEditor(), {
  ...viewPropsSetters,
  presentation: (view, value) => {
    view.presentation = value;
  },
  onSelectionChange: (view, value) => {
    view.onSelectionChange = value;
  },
  label: (view, value) => {
    view.label = value;
  },
  hint: (view, value) => {
    view.hint = value;
  },
  error: (view, value) => {
    view.error = value;
  },
  placeholder: (view, value) => {
    view.placeholder = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  keyboard: (view, value) => {
    view.keyboard = value ?? "default";
  },
  contentType: (view, value) => {
    view.contentType = value;
  },
  autocapitalize: (view, value) => {
    view.autocapitalize = value ?? "sentences";
  },
  autocorrect: (view, value) => {
    view.autocorrect = value ?? true;
  },
  returnKey: (view, value) => {
    view.returnKey = value ?? "default";
  },
  maxLength: (view, value) => {
    view.maxLength = value;
  },
  textColor: (view, value) => {
    view.textColor = value === undefined ? undefined : processColor(value);
  },
  placeholderColor: (view, value) => {
    view.placeholderColor = value === undefined ? undefined : processColor(value);
  },
  fontAsset: (view, value) => { view.fontAsset = value; },
  fontWeight: (view, value) => { view.fontWeight = value; },
  fontSize: (view, value) => {
    view.fontSize = value ?? 17;
  },
  onEdit: (view, value) => {
    view.onEdit = value;
  },
  onSubmit: (view, value) => {
    view.onSubmit = value;
  },
  onFocusChange: (view, value) => {
    view.onFocusChange = value;
  },
});
