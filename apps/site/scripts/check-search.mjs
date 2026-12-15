import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://127.0.0.1:8737";
const checks = {
  en: ["switch", "glass", "registry", "dark mode", "brand", "theme"],
  "pt-br": ["interruptor", "vidro", "registro", "modo escuro", "marca", "tema"],
  de: ["Schalter", "Glas", "Registrierung", "Dunkelmodus", "Marke", "Theme"],
  fr: ["interrupteur", "verre", "registre", "mode sombre", "marque", "thème"],
};
const browser = await chromium.launch({ channel: "chrome" });
try {
  const landing = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await landing.goto(base + "/");
    await landing.locator("body[data-interactive]").waitFor();
    const home = landing.locator("header a.home");
    const dialog = landing.getByRole("dialog");
    const close = dialog.getByRole("button", { name: /close search/i });
    await home.focus();
    for (const shortcut of ["Meta+k", "Control+k"]) {
      await landing.keyboard.press(shortcut);
      await close.waitFor();
      const { fontFamily, fontSize, fontWeight } = await close.evaluate((button) => {
        const style = getComputedStyle(button);
        return { fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight };
      });
      assert.match(fontFamily, /monospace/i);
      assert.equal(fontSize, "12px");
      assert.equal(fontWeight, "500");
      if (shortcut === "Meta+k") await close.click();
      else await landing.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await landing.waitForFunction(() => document.activeElement?.matches("header a.home"));
    }
    console.log("Landing search shortcuts, close button typography, and focus restoration passed");
  } finally {
    await landing.close();
  }

  for (const [lang, words] of Object.entries(checks)) {
    const prefix = lang === "en" ? "" : "/" + lang;
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    try {
      const page = await context.newPage();
      const indexes = new Set();
      page.on("response", (response) => {
        const path = new URL(response.url()).pathname;
        if (path.startsWith("/search/")) indexes.add(path);
      });
      const manifest = JSON.parse(
        readFileSync(new URL("../.generated/manifests/" + lang + ".json", import.meta.url)),
      );
      for (const [i, query] of words.entries()) {
        await page.goto(base + prefix + "/docs/");
        await page.locator("body[data-interactive]").waitFor();
        const head = await page
          .locator('head link[rel="alternate"][hreflang]')
          .evaluateAll((nodes) => Object.fromEntries(nodes.map((el) => [el.hreflang, el.href])));
        assert.deepEqual(Object.keys(head).sort(), ["de", "en", "fr", "pt-BR", "x-default"]);
        assert.equal(
          await page.locator("html").getAttribute("lang"),
          lang === "pt-br" ? "pt-BR" : lang,
        );
        const shortcut = i === 1 ? "Control+k" : "Meta+k";
        const trigger = page.locator("article .page-actions button");
        await trigger.focus();
        await page.keyboard.press(shortcut);
        const dialog = page.getByRole("dialog");
        const input = dialog.getByRole("combobox");
        await input.waitFor();
        await page.waitForFunction(
          () => document.activeElement?.getAttribute("role") === "combobox",
        );
        assert.deepEqual(
          await page.locator(".search-overlay, .search-dialog").evaluateAll((nodes) =>
            nodes.map((node) => {
              const style = getComputedStyle(node);
              return [style.animationName, style.transitionDuration, style.backdropFilter];
            }),
          ),
          [
            ["none", "0s", "none"],
            ["none", "0s", "none"],
          ],
        );
        await page.keyboard.press(i === 1 ? shortcut : "Escape");
        await dialog.waitFor({ state: "detached" });
        await page.waitForFunction(() =>
          document.activeElement?.matches("article .page-actions button"),
        );
        await page.keyboard.press(shortcut);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute("role") === "combobox",
        );
        await page.keyboard.insertText(query);
        assert.equal(await input.inputValue(), query);
        const slugs = [
          ["components/switch"],
          ["liquid-glass", "components/glass-surface", "components/button"],
          ["installation", "agent-api", "testing"],
          ["theming"],
          ["theming"],
          ["theming", "theme-tokens"],
        ];
        const targets = slugs[i].map((slug) => manifest.find((p) => p.slug === slug));
        const options = dialog.getByRole("option");
        await options.first().waitFor();
        const titles = await options.allTextContents();
        const target = targets.find((p) =>
          i >= 3 ? titles[0] === p.title : titles.includes(p.title),
        );
        assert.ok(target, lang + " / " + query + " returned " + JSON.stringify(titles));
        await dialog.getByRole("option", { name: target.title, exact: true }).click();
        await page.waitForURL(
          (url) => url.pathname.replace(/\/$/, "") === target.url.replace(/\/$/, ""),
        );
        console.log(lang, query, "→", target.url, "(" + titles.length + " results)");
      }
      assert.deepEqual([...indexes], ["/search/" + lang + ".json"]);
      await page.goto(base + prefix + "/docs/components/button/");
      await page.locator("body[data-interactive]").waitFor();
      await page.bringToFront();
      const expected = readFileSync(
        new URL("../dist/client/markdown/" + lang + "/components/button.md", import.meta.url),
        "utf8",
      );
      const copied = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/markdown/" + lang + "/components/button.md",
      );
      await page.locator(".page-actions button").click();
      assert.equal(await (await copied).text(), expected);
      await page.waitForFunction(
        async (content) => (await navigator.clipboard.readText()) === content,
        expected,
        { polling: 200 },
      );
      const imported = page
        .locator("article figure")
        .filter({ has: page.locator("pre") })
        .filter({ hasText: "import { Button }" })
        .first();
      await imported.hover();
      await imported.getByRole("button").click();
      await page.waitForFunction(
        async () =>
          (await navigator.clipboard.readText()).trim() ===
          'import { Button } from "nitro-blocks/button";',
        undefined,
        { polling: 200 },
      );
      await page.evaluate(() => localStorage.setItem("theme", "dark"));
      await page.reload();
      await page.locator("#tab-panel-0-1:not([hidden])").waitFor();
      await page.evaluate(() => localStorage.setItem("theme", "light"));
      await page.goto(base + prefix + "/docs/components/button/#tab-panel-0-1");
      await page.locator("#tab-panel-0-1:not([hidden])").waitFor();
      assert.equal(
        await page.locator("#tab-panel-0-1 .device-capture > img").getAttribute("src"),
        "/shots/button-dark.webp",
      );
      const names = { en: "English", de: "Deutsch", "pt-br": "Português (Brasil)", fr: "Français" };
      const next = Object.keys(names)[(Object.keys(names).indexOf(lang) + 1) % 4];
      await page.getByRole("button", { name: new RegExp("^" + names[lang].split(" ")[0]) }).click();
      await page.getByRole("button", { name: names[next], exact: true }).click();
      await page.waitForURL(
        base + (next === "en" ? "" : "/" + next) + "/docs/components/button/#tab-panel-0-1",
      );
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
