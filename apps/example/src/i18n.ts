import type { DeviceLocale } from "./device-locale";

/**
 * User-facing strings live in typed catalogs, one per screen or demo. The example ships English;
 * add a locale by adding a key with the same shape.
 */
export type Locale = "en";

export type PluralForms = {
  zero?: string;
  one: string;
  other: string;
};

export function defineStrings<const Strings extends Record<string, string>>(catalog: {
  en: Strings;
}): Record<Locale, Strings> {
  return catalog;
}

export function useStrings<Strings>(catalog: Record<Locale, Strings>): Strings {
  return catalog.en;
}

/** Replace `{name}` placeholders. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/**
 * Format an English plural message with `{count}`. Checks `count === 0` before `PluralRules`
 * so zero can use a dedicated template.
 */
export function formatPlural(forms: PluralForms, count: number): string {
  if (count === 0 && forms.zero !== undefined) {
    return format(forms.zero, { count });
  }
  const rule =
    typeof Intl !== "undefined" && typeof Intl.PluralRules === "function"
      ? new Intl.PluralRules("en").select(count)
      : count === 1
        ? "one"
        : "other";
  const template = rule === "one" && count === 1 ? forms.one : forms.other;
  return format(template, { count });
}

/*
 * The update prompt and its demo follow the device language, like the `nitro-blocks-ota-ui` label examples
 * they extend, so their catalogs carry every `DeviceLocale`.
 */

/** The update prompt's title. It names the Settings row and screen. */
export const appUpdatesTitles: Record<DeviceLocale, string> = {
  en: "App updates",
  de: "App-Updates",
  "pt-BR": "Atualizações do app",
  fr: "Mises à jour de l’app",
};

/**
 * The Updates page intro outside English. The English intro lives with the other demo intros in
 * `demos/intros`.
 */
export const updatesIntroTranslations: Record<Exclude<DeviceLocale, "en">, { what: string; when: string }> = {
  de: {
    what: "Die Meldung für ein Over-the-Air-Update mit Beispieldaten.",
    when: "Sieh dir an, wie die App auf eine neue Version hinweist.",
  },
  "pt-BR": {
    what: "Uma prévia do aviso de atualização remota com dados de exemplo.",
    when: "Use para ver como o app avisa que uma nova versão está disponível.",
  },
  fr: {
    what: "Un aperçu de l’invite de mise à jour à distance avec des données d’exemple.",
    when: "Voyez comment l’application signale qu’une nouvelle version est disponible.",
  },
};

const updatesDemoEnglish = {
  description: "Preview an over-the-air release with sample data.",
  example: "Example",
  exampleDescription: "The update row of a settings screen, with a sample release. Tap it for the notes.",
  simulation: "Simulation",
  simulationDescription: "Make the sample release required, or start over with a new one.",
  scenario: "Require this update",
  reset: "Reset preview",
  message: "This release makes it easier to find and revisit saved items.",
  feature: "Filter saved items by collection.",
  fix: "Keep the selected filter when returning from search.",
  performance: "Load recent items sooner after launch.",
};

/** The Updates demo page, in the device language like the update prompt it previews. */
export const updatesDemoStrings = {
  en: updatesDemoEnglish,
  de: {
    description: "Vorschau eines Updates mit Beispieldaten.",
    example: "Beispiel",
    exampleDescription: "Ein Beispiel-Update in den Einstellungen. Tippe auf die Zeile, um die Versionshinweise zu lesen.",
    simulation: "Simulation",
    simulationDescription: "Lege das Beispiel-Update als erforderlich fest oder starte die Vorschau neu.",
    scenario: "Dieses Update voraussetzen",
    reset: "Vorschau zurücksetzen",
    message: "Mit dieser Version lassen sich gespeicherte Elemente leichter wiederfinden.",
    feature: "Gespeicherte Elemente nach Sammlung filtern.",
    fix: "Den gewählten Filter bei der Rückkehr aus der Suche beibehalten.",
    performance: "Zuletzt verwendete Elemente nach dem Start schneller laden.",
  },
  "pt-BR": {
    description: "Veja como funciona uma atualização com dados de exemplo.",
    example: "Exemplo",
    exampleDescription: "Uma atualização de exemplo nas configurações. Toque nela para ler as notas da versão.",
    simulation: "Simulação",
    simulationDescription: "Torne a atualização de exemplo obrigatória ou reinicie a prévia.",
    scenario: "Exigir esta atualização",
    reset: "Reiniciar a prévia",
    message: "Esta versão facilita encontrar e revisitar itens salvos.",
    feature: "Filtre os itens salvos por coleção.",
    fix: "Mantenha o filtro selecionado ao voltar da busca.",
    performance: "Carregue itens recentes mais rapidamente ao abrir o app.",
  },
  fr: {
    description: "Prévisualisez une mise à jour avec des données d’exemple.",
    example: "Exemple",
    exampleDescription: "Une mise à jour d’exemple dans les réglages. Touchez la ligne pour lire les notes de version.",
    simulation: "Simulation",
    simulationDescription: "Rendez la mise à jour d’exemple obligatoire ou réinitialisez l’aperçu.",
    scenario: "Exiger cette mise à jour",
    reset: "Réinitialiser l’aperçu",
    message: "Cette version facilite la recherche des éléments enregistrés.",
    feature: "Filtrez les éléments enregistrés par collection.",
    fix: "Conservez le filtre sélectionné en revenant de la recherche.",
    performance: "Chargez plus vite les éléments récents au lancement.",
  },
} satisfies Record<DeviceLocale, typeof updatesDemoEnglish>;
