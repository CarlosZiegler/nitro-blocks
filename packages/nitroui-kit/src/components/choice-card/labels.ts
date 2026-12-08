export type ChoiceLocale = "en" | "de" | "pt-BR" | "fr";

export type ChoiceCardLabels = {
  position: (index: number, count: number, selected: boolean) => string;
  compared: (was: string, now: string) => string;
};

export const choiceCardCopy: Record<ChoiceLocale, ChoiceCardLabels> = {
  en: {
    position: (index, count, selected) => `${index} of ${count}${selected ? ", selected" : ""}`,
    compared: (was, now) => `was ${was}, now ${now}`,
  },
  de: {
    position: (index, count, selected) => `${index} von ${count}${selected ? ", ausgewählt" : ""}`,
    compared: (was, now) => `vorher ${was}, jetzt ${now}`,
  },
  "pt-BR": {
    position: (index, count, selected) => `${index} de ${count}${selected ? ", selecionado" : ""}`,
    compared: (was, now) => `era ${was}, agora ${now}`,
  },
  fr: {
    position: (index, count, selected) => `${index} sur ${count}${selected ? ", sélectionné" : ""}`,
    compared: (was, now) => `était ${was}, maintenant ${now}`,
  },
};
