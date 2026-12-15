import { readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from "node:fs";
const directory = "dist/client/videos/";
const sizes = Object.fromEntries(
  readdirSync(directory)
    .filter((name) => name.endsWith(".mp4") || name.endsWith(".webm"))
    .map((name) => [name, statSync(directory + name).size]),
);
writeFileSync(directory + "manifest.json", JSON.stringify(sizes));
copyFileSync("dist/client/sitemap-en.xml", "dist/client/sitemap-0.xml");
const labels = JSON.parse(readFileSync("src/i18n/editorial.json", "utf8"));
for (const [lang, catalog] of Object.entries({ en: {}, ...labels })) {
  const title = catalog["Page not found"] ?? "Page not found";
  const action = catalog["Back to documentation"] ?? "Back to documentation";
  const htmlLang = lang === "pt-br" ? "pt-BR" : lang;
  const prefix = lang === "en" ? "" : "/" + lang;
  writeFileSync(
    "dist/client" + prefix + "/404.html",
    `<!doctype html><html lang="${htmlLang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Nitro Blocks</title><style>:root{color-scheme:light dark}body{margin:12vh 9vw;font:1rem/1.6 system-ui;background:light-dark(#f9f9f9,#151515);color:light-dark(#262626,#f9f9f9)}a{color:light-dark(#aa3900,#ff9b69)}img{width:3rem}</style><main id="main"><img src="/brand/mark.svg" alt="Nitro Blocks"><h1>${title}</h1><a href="${prefix}/docs/">${action}</a></main></html>`,
  );
}
