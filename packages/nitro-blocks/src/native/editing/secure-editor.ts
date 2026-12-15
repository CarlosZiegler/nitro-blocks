import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeSecureEditor } from "./NativeSecureEditor.nitro";

type SecureEditorProps = Omit<SharedViewProps, "children"> & {
  label: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  disabled: boolean;
  passwordKind: "current-password" | "new-password";
  /** An Apple password-rules descriptor for a suggested new password, such as `minlength: 12;`. */
  passwordRules?: string;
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
    KitSecureEditor: { view: NativeSecureEditor; props: SecureEditorProps };
  }
}

export const SecureEditor = registerView("KitSecureEditor", () => new NativeSecureEditor(), {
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
  passwordKind: (view, value) => {
    view.passwordKind = value;
  },
  passwordRules: (view, value) => {
    view.passwordRules = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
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
