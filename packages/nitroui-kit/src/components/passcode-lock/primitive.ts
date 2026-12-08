import { definePrimitive, type ActionStatus } from "../../core";
import type { KeypadDigit } from "../keypad/primitive";

export type PasscodePhase = "enter" | "create" | "confirm" | "locked" | "complete";
export type PasscodeState = {
  phase: PasscodePhase;
  filled: number;
  busy: boolean;
  invalid: boolean;
};
export type PasscodeActions = { clear(): ActionStatus };
export const passcodeLockPrimitive = definePrimitive<PasscodeState, PasscodeActions>()({
  parts: ["root", "title", "dots", "status", "keypad"],
});

export function passcodeLength(value: number | undefined) {
  return typeof value === "number" && Number.isInteger(value)
    ? Math.min(12, Math.max(4, value))
    : 6;
}

export function remainingLockSeconds(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function createPasscodeEntry(length: number) {
  let entry = new Uint8Array(length);
  let candidate: Uint8Array | undefined;
  let filled = 0;
  function clear() {
    entry.fill(0);
    filled = 0;
  }
  return {
    get filled() {
      return filled;
    },
    digit(digit: KeypadDigit) {
      if (filled >= length) return false;
      entry[filled++] = digit;
      return true;
    },
    delete() {
      if (!filled) return false;
      entry[--filled] = 0;
      return true;
    },
    take() {
      const completed = entry;
      entry = new Uint8Array(length);
      filled = 0;
      return completed;
    },
    stage() {
      candidate?.fill(0);
      candidate = this.take();
    },
    matches() {
      if (!candidate || filled !== length) return false;
      let difference = 0;
      for (let index = 0; index < length; index++) difference |= candidate[index] ^ entry[index];
      return difference === 0;
    },
    clear,
    reset() {
      clear();
      candidate?.fill(0);
      candidate = undefined;
    },
  };
}
