import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [base, output, previous] = process.argv.slice(2);
if (!base || !output)
  throw new Error(
    "Provide the site URL and screenshot directory, optionally followed by the baseline URL",
  );
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const geometry = [];
const landingText = [];
async function capture(width, theme) {
  const height = width === 390 ? 844 : 900;
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function open(path, prefix = base) {
    await page.goto(prefix + path, { waitUntil: "networkidle" });
    if (prefix === base) await page.locator("body[data-interactive]").waitFor();
    await page.evaluate(() => document.fonts.ready);
  }
  async function shot(name, fullPage = false) {
    await page.screenshot({
      path: join(output, name + "-" + width + "-" + theme + ".png"),
      fullPage,
      animations: "disabled",
    });
  }
  async function landing(kind) {
    const sections = await page
      .locator(
        "main > section,.hero h1,.material-object,.study-controls,.site-header,.site-header .home,.site-header .primary,.site-header .tools,.site-footer",
      )
      .evaluateAll((elements) =>
        elements.map((e) => {
          const r = e.getBoundingClientRect();
          return {
            selector: e.id || e.className || e.tagName,
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
          };
        }),
      );
    geometry.push({ kind, width, theme, sections });
    const copy = await page.locator("main > section").allInnerTexts();
    landingText.push({ kind, width, theme, text: copy.map((s) => s.replace(/\s+/g, " ").trim()) });
    await shot(kind);
    await shot(kind + "-full", true);
  }
  try {
    if (previous) {
      await open("/", previous);
      await landing("previous-landing");
    }
    await open("/");
    await landing("landing");
    const toggle = page.getByRole("button", { name: "Theme", exact: true });
    await toggle.click();
    await page.waitForFunction(
      (mode) => document.documentElement.classList.contains(mode),
      theme === "light" ? "dark" : "light",
    );
    await toggle.click();
    await page.waitForFunction((mode) => document.documentElement.classList.contains(mode), theme);

    await page.getByRole("button", { name: "Language", exact: true }).click();
    await page.locator(".language-menu:popover-open").waitFor();
    await shot("language");
    await page.keyboard.press("Escape");
    for (const [name, path] of [
      ["docs", "/docs/"],
      ["button", "/docs/components/button/"],
      ["installation", "/docs/installation/"],
      ["pt-br-installation", "/pt-br/docs/installation/"],
      ["de-button", "/de/docs/components/button/"],
      ["fr-docs", "/fr/docs/"],
    ]) {
      await open(path);
      await shot(name);
    }
    await open("/docs/");
    await page.keyboard.press("Meta+k");
    const dialog = page.getByRole("dialog");
    await dialog.locator("input").fill("switch");
    await dialog.getByText("Switch", { exact: true }).first().waitFor();
    await shot("search");
    await page.keyboard.press("Escape");
    if (width === 390) {
      await page.getByRole("button", { name: "Open Sidebar" }).click();
      await page.locator("#nd-sidebar-mobile[data-state=open]").waitFor();
      await shot("mobile-nav");
    } else {
      await page.getByRole("button", { name: "Selection", exact: true }).click();
      await shot("desktop-nav");
    }
    await page.getByRole("button", { name: /English.*Choose a language/ }).click();
    await page.getByRole("button", { name: "Français", exact: true }).waitFor();
    await shot("docs-language");
    if (errors.length) throw new Error(errors.join("\n"));
  } finally {
    await context.close();
  }
}
try {
  for (const theme of ["light", "dark"]) {
    await Promise.all([390, 1440].map((width) => capture(width, theme)));
    // A narrow CSS viewport at double density captures the actual mobile drawer at 1440 output pixels.
    const context = await browser.newContext({
      viewport: { width: 720, height: 540 },
      deviceScaleFactor: 2,
      colorScheme: theme,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto(base + "/docs/");
    await page.locator("body[data-interactive]").waitFor();
    await page.getByRole("button", { name: "Open Sidebar" }).click();
    await page.locator("#nd-sidebar-mobile[data-state=open]").waitFor();
    await page.screenshot({
      path: join(output, "mobile-nav-1440-" + theme + ".png"),
      animations: "disabled",
    });
    await context.close();
  }
  if (previous) {
    for (const row of landingText.filter((r) => r.kind === "landing")) {
      const baseline = landingText.find(
        (r) => r.kind === "previous-landing" && r.width === row.width && r.theme === row.theme,
      );
      if (JSON.stringify(row.text) !== JSON.stringify(baseline.text))
        throw new Error("Landing copy differs at " + row.width + " in " + row.theme);
    }
    writeFileSync(join(output, "landing-geometry.json"), JSON.stringify(geometry, null, 2));
    console.log(
      "The eight landing sections match the baseline copy in all four viewport/theme combinations.",
    );
  }
} finally {
  await browser.close();
}
