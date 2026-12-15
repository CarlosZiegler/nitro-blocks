import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";

export type CardVariant = "default" | "secondary" | "tertiary" | "outline" | "glass";
export type CardSize = "sm" | "md" | "lg";
export type CardState = { pressable: boolean; disabled: boolean };
export type CardActions = { press(source?: ActionSource): ActionStatus };

export const cardPrimitive = definePrimitive<CardState, CardActions>()({
  parts: ["root", "header", "title", "description", "body", "footer"],
});

/** Only a pressable, enabled card runs its handler. */
export function pressCard(
  state: CardState,
  source: ActionSource,
  onPress?: (details: ActionDetails) => void,
): ActionStatus {
  if (!state.pressable) return "unavailable";
  return activate(state.disabled, source, onPress);
}

/** Where the card's fill comes from: Liquid Glass (with its opaque fallback) or a token surface. */
export function cardMaterial(variant: CardVariant): "glass" | "surface" {
  return variant === "glass" ? "glass" : "surface";
}

/** Only the default card casts the surface shadow; the others separate by fill or border. */
export function cardCastsShadow(variant: CardVariant) {
  return variant === "default";
}
