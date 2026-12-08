// Run against a local static build: node apps/site/scripts/check-component-layout.mjs http://127.0.0.1:4173
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = new URL(process.argv[2] || "http://127.0.0.1:4173");
const directory = new URL("../dist/client/docs/components/", import.meta.url);
const slugs = (await readdir(directory, { withFileTypes: true }))
  .filter((item) => item.isDirectory())
  .map((item) => item.name)
  .filter((s) => !process.env.LAYOUT_SLUG || s === process.env.LAYOUT_SLUG);
assert.ok(slugs.length, "Build the docs before checking layout");
const shotFiles = await readdir(new URL("../dist/client/shots/", import.meta.url));
const videoFiles = await readdir(new URL("../dist/client/videos/", import.meta.url));
const widths = process.env.LAYOUT_WIDTHS?.split(",").map(Number) ?? [
  360, 390, 768, 1024, 1440, 1920,
];

async function auditPage([expectedShots, expectedClip]) {
  await document.fonts.ready;
  const errors = new Set();
  const tolerance = 1; // CSS pixel rounding
  const article = document.querySelector("article .prose");
  const column = article.getBoundingClientRect();
  const header = document.querySelector("article h1");
  const bounds = (el) => el.getBoundingClientRect();
  function inspect(el) {
    if (!(el instanceof HTMLElement) || !el.checkVisibility({ visibilityProperty: true })) return;
    if (el.closest(".visually-hidden, .sr-only")) return;
    if (el.closest("thead") && getComputedStyle(el.closest("thead")).clipPath === "inset(50%)")
      return;
    const rects = [...el.getClientRects()].filter((r) => r.width && r.height);
    if (!rects.length) return;
    const style = getComputedStyle(el);
    // Absolutely positioned controls use their containing block; e.g. the code copy button.
    let parent = style.position === "absolute" ? el.offsetParent : el.parentElement;
    while (parent && ["contents", "inline"].includes(getComputedStyle(parent).display))
      parent = parent.parentElement;
    if (!parent) return;
    const container = style.position === "fixed" ? { left: 0, right: innerWidth } : bounds(parent);
    const inColumn = article.contains(el) || header.contains(el);
    const left = Math.max(0, container.left, inColumn ? column.left : 0);
    const right = Math.min(innerWidth, container.right, inColumn ? column.right : innerWidth);
    const label = el.localName + (el.id ? "#" + el.id : "." + el.className);
    for (const rect of rects) {
      if (rect.left < left - tolerance || rect.right > right + tolerance) {
        errors.add(
          `${label} outside ${parent.localName} (${rect.left.toFixed(1)}–${rect.right.toFixed(1)} vs ${container.left.toFixed(1)}–${container.right.toFixed(1)})`,
        );
      }
    }
    if (el.classList.contains("code-frame")) {
      const button = el.querySelector(".copy-button");
      const code = el.querySelector("code");
      if (button && code && bounds(button).bottom > bounds(code).top + tolerance) {
        errors.add("Copy button overlaps the code text");
      }
    }
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + tolerance) {
      errors.add(`${label} scrolls horizontally (${el.scrollWidth} > ${el.clientWidth})`);
    }
  }
  function inspectTree(root) {
    inspect(root);
    for (const element of root.querySelectorAll("*")) inspect(element);
  }
  function checkViewport() {
    if (document.documentElement.scrollWidth > innerWidth)
      errors.add("Document scrolls horizontally");
  }
  inspectTree(article);
  checkViewport();
  let images = 0;
  let panels = 0;
  const preview = article.querySelector(".appearance-preview");
  const captureImage = ".device-capture > img";
  const sources = [...(preview?.querySelectorAll(captureImage) ?? [])].map((img) =>
    img.getAttribute("src"),
  );
  if (sources.join() !== expectedShots.join())
    errors.add("Appearance tabs differ from the available captures");
  const recordings = [...(preview?.querySelectorAll(".device-recording > video") ?? [])];
  if (recordings.map((video) => video.getAttribute("src")).join() !== (expectedClip ?? ""))
    errors.add("Interaction tab differs from the available recording");
  for (const video of recordings) {
    if (
      video.preload !== "none" ||
      !video.muted ||
      !video.playsInline ||
      !video.controls ||
      !video.poster
    )
      errors.add("Recording must be muted, inline, with controls, a poster and no preload");
  }
  const expectedSections = [
    "installation",
    "usage",
    "anatomy",
    "props",
    "variants-and-sizes",
    "states",
    "controlled",
    "layout",
    "liquid-glass",
    "customization",
    "controller-api",
    "agent-api",
    "accessibility",
    "platform-notes",
    "related",
  ];
  const required = new Set([
    "installation",
    "usage",
    "props",
    "customization",
    "accessibility",
    "related",
  ]);
  const headings = [...article.querySelectorAll("h2")].map((h) => h.id);
  if (
    headings.join() !==
    expectedSections.filter((id) => required.has(id) || headings.includes(id)).join()
  )
    errors.add("Unexpected reference section order");
  if (Boolean(preview) !== Boolean(expectedShots.length || expectedClip))
    errors.add("Preview requires a capture or recording");
  if (!article.querySelector("#props + h3")) errors.add("Prop tables require a part heading");
  if (
    article.textContent.includes("View demo source") ||
    article.querySelector("[data-demo-lines]")
  )
    errors.add("Published example app internals");
  function hasSectionTable(id) {
    for (
      let next = article.querySelector("#" + id)?.nextElementSibling;
      next && next.tagName !== "H2";
      next = next.nextElementSibling
    ) {
      if (next.matches("table") || next.querySelector("table")) return true;
    }
    return false;
  }
  if (!hasSectionTable("props")) errors.add("Missing props table");
  for (const tabs of article.querySelectorAll('[role="tablist"]')) {
    for (const tab of tabs.querySelectorAll('[role="tab"]')) {
      tab.click();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const shown = [...tabs.parentElement.querySelectorAll(':scope > [role="tabpanel"]')].filter(
        (panel) => !panel.hidden,
      );
      if (
        shown.length !== 1 ||
        shown[0].id !== tab.getAttribute("aria-controls") ||
        tab.ariaSelected !== "true"
      ) {
        errors.add("Tab activation failed for " + tab.textContent);
        continue;
      }
      panels++;
      inspectTree(shown[0]);
      checkViewport();
      const imgs = shown[0].querySelectorAll(captureImage);
      const phones = imgs.length + shown[0].querySelectorAll(".device-recording > video").length;
      if (preview.contains(tabs) && phones !== 1)
        errors.add("Appearance must show exactly one capture or clip");
      for (const video of shown[0].querySelectorAll(".device-recording > video")) {
        const r = bounds(video);
        if (r.left < column.left - tolerance || r.right > column.right + tolerance)
          errors.add("Clipped recording " + video.src);
        const ratio = +video.getAttribute("height") / +video.getAttribute("width");
        if (Math.abs(video.clientHeight - video.clientWidth * ratio) > 2)
          errors.add("Distorted recording " + video.src);
      }
      for (const img of imgs) {
        img.scrollIntoView({ block: "center", behavior: "instant" });
        await img.decode();
        if (
          +img.getAttribute("width") !== img.naturalWidth ||
          +img.getAttribute("height") !== img.naturalHeight
        ) {
          errors.add("Incorrect intrinsic image dimensions for " + img.src);
        }
        const imageStyle = getComputedStyle(img);
        const width =
          img.clientWidth -
          parseFloat(imageStyle.paddingLeft) -
          parseFloat(imageStyle.paddingRight);
        if (
          imageStyle.objectFit !== "cover" ||
          img.clientHeight < 60 ||
          img.clientHeight >= (width * img.naturalHeight) / img.naturalWidth
        ) {
          errors.add("Missing or invalid component crop " + img.src);
        }
        // Check every ancestor up to the article, including clipping/scroll containers.
        const r = bounds(img);
        for (
          let ancestor = img.parentElement;
          ancestor && article.contains(ancestor);
          ancestor = ancestor.parentElement
        ) {
          const box = bounds(ancestor);
          if (r.left < box.left - tolerance || r.right > box.right + tolerance)
            errors.add("Clipped image " + img.src);
        }
        images++;
      }
    }
  }
  return { errors: [...errors], images, panels };
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" },
);
try {
  let total = 0;
  for (const width of widths) {
    const queue = [...slugs];
    const failures = [];
    let images = 0;
    let panels = 0;
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        try {
          while (queue.length) {
            const slug = queue.shift();
            const response = await page.goto(new URL(`docs/components/${slug}/`, base).href);
            assert.equal(response.status(), 200);
            await page.locator("body[data-interactive] article .prose").waitFor({ timeout: 8000 });
            // Light and Dark already show the Liquid Glass sections, so glass captures are not a tab.
            const expected = ["light", "dark"].flatMap((appearance) => {
              const file = ["webp", "png"]
                .map((ext) => `${slug}-${appearance}.${ext}`)
                .find((name) => shotFiles.includes(name));
              return file ? ["/shots/" + file] : [];
            });
            const clip = videoFiles.includes(slug + ".mp4")
              ? "/videos/" + slug + ".mp4"
              : undefined;
            const result = await page.evaluate(auditPage, [expected, clip]);
            if (result.errors.length) failures.push({ slug, errors: result.errors });
            images += result.images;
            panels += result.panels;
          }
        } finally {
          await page.close();
        }
      }),
    );
    console.log(
      `${width}px: ${slugs.length} pages, ${panels} panels, ${images} images, ${failures.length} failures`,
    );
    for (const failure of failures) console.error(failure.slug, failure.errors.slice(0, 5));
    total += failures.length;
  }
  assert.equal(total, 0, "Component layout failures");
} finally {
  await browser.close();
}
