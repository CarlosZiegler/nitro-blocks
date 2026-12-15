export type KeypadLabels = { decimal: string; backspace: string; biometric: string };

export const keypadLabels: Record<string, KeypadLabels> = {
  en: { decimal: "Decimal separator", backspace: "Delete digit", biometric: "Use biometrics" },
  de: {
    decimal: "Dezimaltrennzeichen",
    backspace: "Ziffer löschen",
    biometric: "Biometrie verwenden",
  },
  pt: { decimal: "Separador decimal", backspace: "Apagar dígito", biometric: "Usar biometria" },
  fr: {
    decimal: "Séparateur décimal",
    backspace: "Effacer le chiffre",
    biometric: "Utiliser la biométrie",
  },
};
