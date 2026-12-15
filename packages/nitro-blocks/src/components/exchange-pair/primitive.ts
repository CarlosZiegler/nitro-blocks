import {
  definePrimitive,
  type ActionSource,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createValueStore } from "../../core/value-store";

export type ExchangePairActions = { swap(source?: ActionSource): ChangeStatus };
export type ExchangePairState = { reversed: boolean; disabled: boolean };
export const exchangePairPrimitive = definePrimitive<ExchangePairState, ExchangePairActions>()({
  parts: ["root", "card", "label", "amount", "swap", "rate"],
});

export function createExchangeDirection(options: () => ValueOptions<boolean>) {
  const value = createValueStore(options, false);
  return {
    ...value,
    swap(source: ActionSource = "api") {
      return value.change(!value.get(), source);
    },
  };
}
