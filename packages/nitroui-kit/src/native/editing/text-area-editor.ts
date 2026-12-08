import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeTextAreaEditor } from "./NativeTextAreaEditor.nitro";
import type { TextCapitalization } from "./text-editor";

type TextAreaEditorProps = Omit<SharedViewProps, "children"> & {
  label: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  disabled: boolean;
  autocapitalize?: TextCapitalization;
  autocorrect?: boolean;
  maxLength?: number;
  /** The height the editor starts at, in lines. */
  minRows: number;
  /** The height at which the editor stops growing and scrolls, in lines. */
  maxRows: number;
  textColor?: ColorValue;
  placeholderColor?: ColorValue;
  fontSize?: number;
  lineHeight?: number;
  fontAsset?: string;
  fontWeight?: string;
  onEdit: (value: string) => void;
  onLayoutInvalidated: () => void;
  onFocusChange: (focused: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitTextAreaEditor: { view: NativeTextAreaEditor; props: TextAreaEditorProps };
  }
}

export const TextAreaEditor = registerView("KitTextAreaEditor", () => new NativeTextAreaEditor(), {
  ...viewPropsSetters,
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
  autocapitalize: (view, value) => {
    view.autocapitalize = value ?? "sentences";
  },
  autocorrect: (view, value) => {
    view.autocorrect = value ?? true;
  },
  maxLength: (view, value) => {
    view.maxLength = value;
  },
  minRows: (view, value) => {
    view.minRows = value;
  },
  maxRows: (view, value) => {
    view.maxRows = value;
  },
  textColor: (view, value) => {
    view.textColor = value === undefined ? undefined : processColor(value);
  },
  placeholderColor: (view, value) => {
    view.placeholderColor = value === undefined ? undefined : processColor(value);
  },
  fontAsset: (view, value) => { view.fontAsset = value; },
  fontWeight: (view, value) => { view.fontWeight = value; },
  lineHeight: (view, value) => { view.lineHeight = value; },
  fontSize: (view, value) => {
    view.fontSize = value ?? 17;
  },
  onEdit: (view, value) => {
    view.onEdit = value;
  },
  onLayoutInvalidated: (view, value) => {
    view.onLayoutInvalidated = value;
  },
  onFocusChange: (view, value) => {
    view.onFocusChange = value;
  },
});
