import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://127.0.0.1:8737";
const editorial = JSON.parse(readFileSync(new URL("../src/i18n/editorial.json", import.meta.url)));
const browser = await chromium.launch({ channel: "chrome" });

async function checkSidebar(page, mobile, check) {
  const toggle = 'button[aria-controls="nd-sidebar-mobile"]';
  const sidebar = page.locator(mobile ? "#nd-sidebar-mobile" : "#nd-sidebar");
  if (mobile) await page.locator("#nd-subnav").locator(toggle).click();
  await sidebar.waitFor();
  try {
    await check(sidebar.locator("[data-radix-scroll-area-viewport]"));
  } finally {
    if (mobile) {
      await page.keyboard.press("Escape");
      await sidebar.waitFor({ state: "hidden" });
    }
  }
}

async function checkToggle(page, mobile, { jump = false } = {}) {
  const rows = page.locator(".catalog-item strong");
  await rows.filter({ hasText: "Switch" }).waitFor();
  assert.deepEqual(await rows.allTextContents(), ["ToggleButton", "Switch"]);
  const trigger = page.locator("[data-toc-popover-trigger]");
  const toc = page.locator(mobile ? "[data-toc-popover-content]" : "#nd-toc");
  if (mobile) await trigger.click();
  const links = toc.locator("a");
  assert.deepEqual(await links.evaluateAll((items) => items.map((item) => item.hash)), [
    "#actions",
    "#selection",
  ]);
  assert.deepEqual(
    await links.evaluateAll((items) => items.filter((item) => !document.querySelector(item.hash))),
    [],
    "Every TOC link must point to a displayed category",
  );
  if (jump) {
    await links.filter({ hasText: "Actions" }).click();
    await page.waitForURL(/\?q=toggle#actions$/);
  } else if (mobile) {
    await trigger.click();
  }
  await checkSidebar(page, mobile, async (tree) => {
    await tree.getByRole("link", { name: "Switch", exact: true }).waitFor();
    assert.deepEqual(await tree.getByRole("button").allTextContents(), ["Actions", "Selection"]);
    assert.deepEqual(await tree.getByRole("link").allTextContents(), ["ToggleButton", "Switch"]);
  });
}

try {
  for (const width of [390, 1440]) {
    const mobile = width === 390;
    for (const prefix of ["", "/pt-br", "/de", "/fr"]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const lang = prefix.slice(1) || "en";
      const manifest = JSON.parse(
        readFileSync(new URL("../.generated/manifests/" + lang + ".json", import.meta.url)),
      );
      const total = manifest.filter((entry) => entry.slug.startsWith("components/")).length;
      const catalog = base + prefix + "/docs/components/";
      let releaseScripts;
      const scripts = new Promise((resolve) => (releaseScripts = resolve));
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await page.route("**/assets/*.js", async (route) => {
          await scripts;
          await route.continue();
        });
        const rows = page.locator(".catalog-item");
        const visibleRows = page.locator(".catalog-item:visible");
        const visibleToc = page.locator("#nd-toc:visible, [data-toc-popover-trigger]:visible");
        const desktopTree = page.locator("#nd-sidebar [data-radix-scroll-area-viewport]");
        await page.goto(catalog, { waitUntil: "commit" });
        await visibleRows.last().waitFor();
        assert.equal(await visibleRows.count(), total, "Unfiltered rows must render without JS");
        assert.equal(await visibleToc.count(), 1, "The unfiltered TOC must render without JS");
        if (!mobile) assert.equal(await desktopTree.isVisible(), true);

        await page.goto(catalog + "?q=toast", { waitUntil: "commit" });
        await rows.last().waitFor({ state: "attached" });
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        assert.equal(await visibleRows.count(), 0, "Filtered URLs must hide the static rows");
        assert.equal(await visibleToc.count(), 0, "Filtered URLs must hide the static TOC");
        if (!mobile) assert.equal(await desktopTree.isVisible(), false);

        releaseScripts();
        await page.locator("body[data-interactive]").waitFor();
        const filter = page.locator(".catalog-filter");
        assert.equal(await filter.inputValue(), "toast");
        assert.ok((await visibleRows.count()) < total);
        assert.equal(await visibleRows.filter({ hasText: "Toast" }).first().isVisible(), true);

        if (!prefix) {
          await filter.fill("toggle");
          await checkToggle(page, mobile, { jump: true });

          await rows.filter({ has: page.locator("strong", { hasText: /^Switch$/ }) }).click();
          await page.waitForURL("**/docs/components/switch/");
          await page.goBack();
          await page.waitForURL(/\?q=toggle#actions$/);
          await filter.waitFor();
          assert.equal(await filter.inputValue(), "toggle");
          await checkToggle(page, mobile);
          await page.goForward();
          await page.waitForURL("**/docs/components/switch/");
          await page.goBack();
          await filter.waitFor();
          assert.equal(await filter.inputValue(), "toggle");
        }

        await filter.fill("no-match-123");
        assert.equal(await visibleRows.count(), 0);
        assert.equal(await visibleToc.count(), 0);
        const emptyStatus = "No matching components";
        const status = page.locator(".catalog").getByRole("status");
        assert.equal(await status.isVisible(), true);
        assert.equal(await status.textContent(), editorial[lang]?.[emptyStatus] ?? emptyStatus);
        await checkSidebar(page, mobile, async (tree) => {
          assert.equal(await tree.locator("a, button").count(), 0);
        });
        assert.equal(new URL(page.url()).searchParams.get("q"), "no-match-123");

        await filter.fill("");
        assert.equal(await visibleRows.count(), total);
        assert.equal(await visibleToc.count(), 1);
        if (!prefix) {
          await checkSidebar(page, mobile, async (tree) => {
            await tree.getByRole("button", { name: "Feedback" }).click();
            await tree.getByRole("link", { name: "Alert", exact: true }).waitFor();
          });
        }
        assert.equal(new URL(page.url()).search, "");
        assert.deepEqual(errors, []);
      } finally {
        releaseScripts();
        await page.close();
      }
      console.log(
        lang,
        width + "px",
        total + " static families",
        "cold filter, navigation, empty state and clearing passed",
        ...(prefix ? [] : ["(including Back and Forward)"]),
      );
    }
  }
} finally {
  await browser.close();
}
