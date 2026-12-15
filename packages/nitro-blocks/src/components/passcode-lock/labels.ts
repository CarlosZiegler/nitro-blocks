export interface PasscodeLabels {
  keypad: string;
  enter: string;
  create: string;
  confirm: string;
  failed: string;
  biometricFailed: string;
  mismatch: string;
  unavailable: string;
  busy: string;
  complete: string;
  created: string;
  /** A localized announcement of the number of filled slots and total slots. */
  progress(filled: number, length: number): string;
  lockout(seconds: number): string;
}

export const passcodeLabels: Record<string, PasscodeLabels> = {
  en: {
    keypad: "Passcode keypad",
    enter: "Enter passcode",
    create: "Create a passcode",
    confirm: "Confirm your passcode",
    failed: "Incorrect passcode",
    biometricFailed: "Biometric verification did not succeed. Try again or enter your passcode.",
    mismatch: "Passcodes do not match",
    unavailable: "Could not verify. Try again.",
    busy: "Checking",
    complete: "Unlocked",
    created: "Passcode created",
    progress: (filled, length) => `${filled} of ${length} digits entered`,
    lockout: (seconds) => `Try again in ${seconds} s`,
  },
  de: {
    keypad: "Code-Tastatur",
    enter: "Code eingeben",
    create: "Code erstellen",
    confirm: "Code bestätigen",
    failed: "Falscher Code",
    biometricFailed: "Biometrische Prüfung fehlgeschlagen. Erneut versuchen oder Code eingeben.",
    mismatch: "Die Codes stimmen nicht überein",
    unavailable: "Prüfung fehlgeschlagen. Erneut versuchen.",
    busy: "Wird geprüft",
    complete: "Entsperrt",
    created: "Code erstellt",
    progress: (filled, length) => `${filled} von ${length} Ziffern eingegeben`,
    lockout: (seconds) => `Erneut versuchen in ${seconds} s`,
  },
  pt: {
    keypad: "Teclado do código",
    enter: "Digite o código",
    create: "Crie um código",
    confirm: "Confirme o código",
    failed: "Código incorreto",
    biometricFailed: "A verificação biométrica falhou. Tente novamente ou digite o código.",
    mismatch: "Os códigos são diferentes",
    unavailable: "Não foi possível verificar. Tente novamente.",
    busy: "Verificando",
    complete: "Desbloqueado",
    created: "Código criado",
    progress: (filled, length) => `${filled} de ${length} dígitos inseridos`,
    lockout: (seconds) => `Tente novamente em ${seconds} s`,
  },
  fr: {
    keypad: "Clavier du code",
    enter: "Saisissez le code",
    create: "Créez un code",
    confirm: "Confirmez votre code",
    failed: "Code incorrect",
    biometricFailed: "La vérification biométrique a échoué. Réessayez ou saisissez le code.",
    mismatch: "Les codes ne correspondent pas",
    unavailable: "La vérification a échoué. Réessayez.",
    busy: "Vérification",
    complete: "Déverrouillé",
    created: "Code créé",
    progress: (filled, length) => `${filled} chiffres saisis sur ${length}`,
    lockout: (seconds) => `Réessayez dans ${seconds} s`,
  },
};
