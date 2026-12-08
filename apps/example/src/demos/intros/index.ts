import { defineStrings } from "../../i18n";
import { actions } from "./actions";
import { charts } from "./charts";
import { collections } from "./collections";
import { effects } from "./effects";
import { extras, extrasWhen } from "./extras";
import { feedback } from "./feedback";
import { forms } from "./forms";
import { layout } from "./layout";
import { media } from "./media";
import { overlays } from "./overlays";
import { selection } from "./selection";

/**
 * The "when to use it" line of every demo intro, by catalog slug. The "what it is" line is the
 * catalog summary, so the example and the docs site describe a component the same way.
 */
export const whenToUse = defineStrings({
  en: {
    ...actions,
    ...forms,
    ...selection,
    ...collections,
    ...overlays,
    ...feedback,
    ...charts,
    ...layout,
    ...media,
    ...effects,
    ...extrasWhen,
  },
});

/** Name and summary of the example-only pages that have no catalog entry. */
export const extraIntros = defineStrings({ en: extras });
