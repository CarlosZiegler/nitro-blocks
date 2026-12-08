import { create } from "@orama/orama";
import type { Language } from "./languages";

const tokenizers = { en: "english", "pt-br": "portuguese", de: "german", fr: "french" } as const;

export function createSearchIndex(lang: Language) {
  return create({
    id: "nitroui-docs-" + lang,
    sort: { enabled: false },
    schema: {
      title: "string",
      searchTitle: "string",
      description: "string",
      url: "string",
      body: "string",
    },
    language: tokenizers[lang],
  });
}
