import assert from "node:assert/strict";
import { chromium, devices } from "playwright-core";

const base = process.argv[2] ?? "http://127.0.0.1:8737";
const browser = await chromium.launch({ channel: "chrome" });

async function transforms(card) {
  return card.evaluate(async (link) => {
    const parts = [...link.querySelectorAll(".link-arrow, img")].filter(
      (part) => getComputedStyle(part).display !== "none",
    );
    const animations = parts.flatMap((part) => part.getAnimations());
    if (animations.length > 0) await Promise.all(animations.map((animation) => animation.finished));
    return parts.map((part) => getComputedStyle(part).transform);
  });
}

async function checkPreviews(options, reduced) {
  const page = await browser.newPage(options);
  const mediaRequests = [];
  page.on("request", (request) => {
    if (request.resourceType() === "media") mediaRequests.push(request.url());
  });
  const demo = page.locator(".app-demo-section");
  const stage = demo.locator(".device-screen");
  const toggle = demo.locator(".playback-toggle");
  const video = stage.locator("video");

  try {
    await page.goto(base);
    await page.locator("body[data-interactive]").waitFor();
    assert.equal(mediaRequests.length, 0);

    await demo.locator(".scene-tablist").scrollIntoViewIfNeeded();
    await toggle.getByText(reduced ? "Play preview" : "Pause preview").waitFor();
    const before = await demo.boundingBox();
    const effects = demo.getByRole("tab", { name: "Effects" });
    await effects.click();
    assert.equal(await effects.getAttribute("aria-selected"), "true");
    const after = await demo.boundingBox();
    assert.equal(after.height, before.height);

    await stage.evaluate((screen) => screen.scrollIntoView({ block: "center" }));
    if (reduced) {
      await stage.locator("img").waitFor();
      assert.equal(await video.count(), 0);
      assert.equal(mediaRequests.length, 0);
      await toggle.click();
      await stage.evaluate((screen) => screen.scrollIntoView({ block: "center" }));
    }
    await video.waitFor();
    await page.waitForFunction(() => {
      const current = document.querySelector(".app-demo-stage video");
      return current?.currentTime > 0;
    });
    assert.ok(mediaRequests.length > 0);
    assert.ok(mediaRequests.every((url) => new URL(url).pathname.includes("landing-effects")));
    assert.equal(await video.evaluate((element) => element.muted && element.playsInline && element.loop), true);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => document.querySelector(".app-demo-stage video")?.paused);
  } finally {
    await page.close();
  }
}

try {
  for (const [options, animated] of [
    [{ viewport: { width: 1440, height: 900 } }, true],
    [{ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }, false],
    [devices["iPhone 15"], false],
  ]) {
    const page = await browser.newPage(options);
    try {
      await page.goto(base);
      const card = page.locator("a.specimen").first();
      await card.hover();
      const motion = await transforms(card);
      assert.equal(motion.length, 2);
      assert.ok(motion.every((value) => (value !== "none") === animated));

      if (options.hasTouch) {
        const href = await card.getAttribute("href");
        await card.tap();
        await page.waitForURL(new URL(href, base).href);
        await page.goBack();
        await page.locator("body[data-interactive]").waitFor();
        await card.waitFor({ state: "visible" });
        assert.deepEqual(await transforms(card), ["none", "none"]);
      } else {
        await page.mouse.move(0, 0);
        await card.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        assert.equal(await card.evaluate((link) => link.matches(":focus-visible")), true);
        assert.equal(await card.evaluate((link) => getComputedStyle(link).outlineStyle), "solid");
      }
    } finally {
      await page.close();
    }
  }
  await checkPreviews(devices["iPhone 15"], false);
  await checkPreviews({ ...devices["iPhone 15"], reducedMotion: "reduce" }, true);
  console.log("Landing motion and viewport playback passed on fine and touch pointers and with reduced motion.");
} finally {
  await browser.close();
}
