import { launch } from "./launch";

export type DeviceLocale = "en" | "de" | "pt-BR" | "fr";

function deviceLanguage(): string | undefined {
  if (launch.locale) return launch.locale;
  try {
    return new Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

export function deviceLocale(): DeviceLocale {
  switch (deviceLanguage()?.toLowerCase().split(/[-_]/)[0]) {
    case "de":
      return "de";
    case "pt":
      return "pt-BR";
    case "fr":
      return "fr";
    default:
      return "en";
  }
}
