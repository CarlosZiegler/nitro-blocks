import type { ActionDetails, ActionSource } from "./index";

export function actionDetails(source: ActionSource): ActionDetails {
  let prevented = false;
  return {
    source,
    get defaultPrevented() {
      return prevented;
    },
    preventDefault() {
      prevented = true;
    },
  };
}
