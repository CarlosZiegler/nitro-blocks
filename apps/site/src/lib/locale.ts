import { useRouterState } from "@tanstack/react-router";
import { pathFor, splitPath, type Language } from "./languages";
import english from "../i18n/landing.en.json";
import portuguese from "../i18n/landing.pt-br.json";
import german from "../i18n/landing.de.json";
import french from "../i18n/landing.fr.json";
import editorial from "../i18n/editorial.json";
export const landings = { en: english, "pt-br": portuguese, de: german, fr: french };
export function translate(lang: Language, text: string) {
  return lang === "en" ? text : ((editorial[lang] as Record<string, string>)[text] ?? text);
}
export function useLocale() {
  const { lang, path } = splitPath(useRouterState({ select: (s) => s.location.pathname }));
  return {
    lang,
    path,
    url: (s: string) => pathFor(lang, s),
    t: (s: string) => translate(lang, s),
    landing: landings[lang],
  };
}
