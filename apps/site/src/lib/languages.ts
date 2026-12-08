import { defineI18n } from "fumadocs-core/i18n";
import names from "../i18n/languages.json";

export const languages = ["en", "pt-br", "de", "fr"] as const;
export type Language = (typeof languages)[number];
/** Each language's own name (autonym), for the language switcher. */
export const languageNames = names satisfies Record<Language, string>;
export const languageTag = (language: Language) => (language === "pt-br" ? "pt-BR" : language);
export const i18n = defineI18n({
  languages: [...languages],
  defaultLanguage: "en",
  hideLocale: "default-locale",
  parser: "dir",
  fallbackLanguage: null,
});
export function pathFor(lang: Language, path: string) {
  return (lang === "en" ? "" : "/" + lang) + path;
}
export function splitPath(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0] as Language;
  const lang = languages.includes(first) && first !== "en" ? (segments.shift() as Language) : "en";
  return { lang, path: "/" + (segments.length ? segments.join("/") + "/" : "") };
}
export const origin = "https://nitroui.zietec.dev";
