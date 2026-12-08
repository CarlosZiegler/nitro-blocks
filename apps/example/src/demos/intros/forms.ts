/** When to use each forms component, shown in the intro of its demo page. */
export const forms: Record<string, string> = {
  "text-field": "Use it for one line of text with a visible name, such as an email address or a full name.",
  input: "Use it when you build your own field layout and only need the editor, such as a custom row.",
  "secure-field": "Use it for passwords and other secrets, so the system can autofill and suggest them.",
  "text-area": "Use it for text that runs over several lines, such as delivery notes or feedback.",
  "search-field": "Use it to filter or search a list or a catalog, at the top of the screen it searches.",
  autocomplete: "Use it when the value comes from a long list a person would rather type than scroll, such as a city.",
  "input-group": "Use it when a value needs fixed context beside it, such as a currency symbol or a domain suffix.",
  "input-otp": "Use it for a one-time code sent by text message or email, such as a sign-in verification.",
  label: "Use it to name a field you compose yourself, and to mark it as required.",
  description: "Use it for a short hint under a field that explains what to enter or what the value is used for.",
  "field-error": "Use it under a field to say what is wrong with its value and how to fix it.",
  "control-field": "Use it for a settings row where a switch or checkbox needs a name and a short explanation.",
  keypad: "Use it when a screen enters numbers with its own keys, such as an amount or a PIN, without the system keyboard.",
  "amount-field": "Use it to enter an amount of money, such as a transfer, with quick amounts and a spending limit.",
  "exchange-pair": "Use it to show what one currency converts to before a person confirms an exchange.",
  "passcode-lock": "Use it to unlock a sensitive area of the app, such as a wallet, with a short numeric passcode.",
};
