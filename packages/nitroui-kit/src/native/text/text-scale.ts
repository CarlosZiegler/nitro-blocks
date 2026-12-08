import { readTextScale, unitTextScale, type TextScaleFactors } from "../../theme/dynamic-type";
import { TextScale } from "./TextScale.nitro";

let service: TextScale | undefined;
let current: TextScaleFactors | undefined;

function read(): TextScaleFactors {
  try {
    const native = (service ??= new TextScale());
    return readTextScale((role) => native.factor(role));
  } catch {
    return unitTextScale;
  }
}

/** The person's text size setting as an external store, for `useSyncExternalStore`. */
export const textScale = {
  getSnapshot(): TextScaleFactors {
    return (current ??= read());
  },
  subscribe(onChange: () => void): () => void {
    current = read();
    try {
      const stop = (service ??= new TextScale()).observe(() => {
        current = read();
        onChange();
      });
      return typeof stop === "function" ? stop : () => {};
    } catch {
      return () => {};
    }
  },
};

