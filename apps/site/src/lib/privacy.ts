import english from "../i18n/privacy.en.json";
import portuguese from "../i18n/privacy.pt-br.json";
import german from "../i18n/privacy.de.json";
import french from "../i18n/privacy.fr.json";

/** The privacy policy for the example app and this site, one catalog per language. */
export const privacyPolicies = { en: english, "pt-br": portuguese, de: german, fr: french };
export type PrivacyPolicy = typeof english;
