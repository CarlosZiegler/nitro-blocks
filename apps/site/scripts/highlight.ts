import { createHighlighter } from "shiki";
import { light, dark } from "./syntax";
const highlighter = await createHighlighter({
  themes: [light, dark],
  langs: ["tsx", "ts", "bash"],
});
export function highlight(code: string, lang: "tsx" | "bash") {
  const { tokens } = highlighter.codeToTokens(code, {
    lang,
    themes: { light: light.name, dark: dark.name },
    defaultColor: false,
  });
  return tokens
    .map((line) =>
      line
        .map((token) => {
          const style = token.htmlStyle ?? {};
          const text = token.content
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;");
          return (
            '<span style="' +
            Object.entries(style)
              .map(([name, value]) => name + ":" + value)
              .join(";") +
            '">' +
            text +
            "</span>"
          );
        })
        .join(""),
    )
    .join("\n");
}
