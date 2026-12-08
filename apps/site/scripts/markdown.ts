import { pathFor, type Language } from "../src/lib/languages";
import { localizeGuideVisual } from "./guide-visuals";

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[`*'’]/g, "")
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");
// Escape literal prose for MDX while preserving Markdown code spans, including
// double-backtick spans that contain template literals.
function inlineMdx(text: string, lang: Language) {
  return text.replace(/(`+)(.*?)\1(?!`)|[^`]+|`/g, (part, delimiter) =>
    delimiter
      ? part
      : part
          .replaceAll("{", "&#123;")
          .replaceAll("}", "&#125;")
          .replace(/<(?!https?:)/g, "&lt;")
          .replace(/\]\((\/docs\/|\/#)/g, (_, prefix) => "](" + pathFor(lang, prefix)),
  );
}

export function localizeMarkdown(
  source: string,
  translate: (text: string) => string,
  lang: Language,
  familyTitle?: string,
) {
  const resolve = (text: string) => inlineMdx(translate(text), lang);
  const headings = new Map<string, number>();
  if (familyTitle) headings.set(slugify(familyTitle), 1);
  function heading(text: string) {
    const explicit = text.match(/ \[#([^\]]+)\]$/);
    const label = text.replace(/ \[#[^\]]+\]$/, "");
    const base = slugify(label),
      count = headings.get(base) ?? 0;
    headings.set(base, count + 1);
    const id = explicit?.[1] ?? (count ? base + "-" + count : base);
    return resolve(label) + " [#" + id + "]";
  }
  let fence = false;
  const paragraphs = source.split(/(\n\s*\n)/);
  return paragraphs
    .map((paragraph) => {
      if (!paragraph.trim()) return paragraph;
      const result: string[] = [];
      let prose: string[] = [];
      function flush() {
        if (prose.length) result.push(resolve(prose.join(" ").trim()));
        prose = [];
      }
      for (const line of paragraph.split("\n")) {
        if (line.startsWith("```")) {
          flush();
          fence = !fence;
          result.push(line);
          continue;
        }
        if (!fence && line.startsWith("<")) {
          const visual = localizeGuideVisual(line, translate, lang);
          if (visual !== undefined) {
            flush();
            result.push(visual);
            continue;
          }
        }
        if (fence || !line.trim() || /^\s*<|^<!--|^---$/.test(line)) {
          flush();
          result.push(line);
          continue;
        }
        if (line.startsWith("|")) {
          flush();
          result.push(
            line
              .split(/(?<!\\)\|/)
              .map((cell) => (cell.trim() ? " " + resolve(cell.trim()) + " " : ""))
              .join("|"),
          );
          continue;
        }
        const prefix = line.match(/^(#{2,6} |\s*[-*] |\s*\d+[.)] |> )/);
        if (prefix) {
          flush();
          const text = line.slice(prefix[0].length);
          result.push(prefix[0] + (prefix[0].startsWith("#") ? heading(text) : resolve(text)));
          continue;
        }
        prose.push(line);
      }
      flush();
      return result.join("\n");
    })
    .join("");
}
