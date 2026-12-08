import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/EditorProbe";

/** What the OS holds for the editor that has, or last had, focus. */
export interface EditorReading {
  /** False when no SDK editor has been focused. The other fields are then empty. */
  found: boolean;
  text: string;
  /** Caret position in UTF-16 units. */
  caret: number;
  /** The editor holds provisional input-method text. */
  composing: boolean;
  /** The error and hint assistive technology hears with the editor. */
  hint: string;
  fontSize: number;
  placeholderFontSize: number;
  height: number;
  searchReturnKey: boolean;
  oneTimeCodeAutofill: boolean;
  numberPad: boolean;
}

export interface FieldSemanticsReading {
  hint: string;
  button: boolean;
  disabled: boolean;
  activated: boolean;
}

export interface FieldGlassReading {
  interactive: boolean;
  hitTesting: boolean;
}

/**
 * Test support for the native editors. It drives the focused editor the way an input method does
 * and reads back what the OS holds. It works in debug builds only. A release build finds nothing.
 */
@iOS({ language: "swift", implementation: { className: "HybridEditorProbe" } })
@Android({ language: "kotlin", implementation: { className: "HybridEditorProbe" } })
export declare class EditorProbe extends HybridObject {
  public constructor();
  /** Types text at the caret. */
  type(text: string): boolean;
  /** Starts or replaces provisional text at the caret, as an input method does while composing. */
  compose(text: string): boolean;
  /** Confirms the provisional text, as choosing a candidate does. */
  commit(): boolean;
  /** Sends a hardware Enter or soft IME action. On iOS, invokes the single-line editor’s Return delegate. */
  pressReturn(hardware: boolean): boolean;
  /** Gives the editor a text size category, as the Dynamic Type setting does. iOS only. */
  setTextSize(label: string, category: string): boolean;
  /** Reads a field's exposed accessibility element and optionally performs its default action. iOS only. */
  readSemantics(label: string, activate: boolean): FieldSemanticsReading | undefined;
  /** Reads the glass surface beside the labeled editor. iOS 26+ only. */
  readGlass(label: string): FieldGlassReading | undefined;
  read(): EditorReading;
  /**
   * Posts the notification iOS sends once a docked keyboard of `height` points has appeared, as if
   * it covered the bottom of the screen. Returns false without a focused editor. iOS only.
   */
  showKeyboard(height: number): boolean;
  /**
   * The space between the focused editor's bottom edge and the top of a keyboard of `height`
   * points, in points. Negative while the keyboard would cover the editor. iOS only.
   */
  keyboardClearance(height: number): number;
}
