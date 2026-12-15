export type TimelineLocale = "en" | "de" | "pt-BR" | "fr";

export type TimelineLabels = {
  done: string;
  current: string;
  upcoming: string;
  failed: string;
  step: (index: number, count: number) => string;
};

export const timelineCopy: Record<TimelineLocale, TimelineLabels> = {
  en: {
    done: "completed",
    current: "current",
    upcoming: "upcoming",
    failed: "failed",
    step: (index, count) => `Step ${index} of ${count}`,
  },
  de: {
    done: "abgeschlossen",
    current: "aktuell",
    upcoming: "ausstehend",
    failed: "fehlgeschlagen",
    step: (index, count) => `Schritt ${index} von ${count}`,
  },
  "pt-BR": {
    done: "concluído",
    current: "atual",
    upcoming: "pendente",
    failed: "falhou",
    step: (index, count) => `Passo ${index} de ${count}`,
  },
  fr: {
    done: "terminé",
    current: "en cours",
    upcoming: "à venir",
    failed: "échoué",
    step: (index, count) => `Étape ${index} sur ${count}`,
  },
};
