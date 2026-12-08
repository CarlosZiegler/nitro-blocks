import { chromium, errors } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";
const [base = "http://127.0.0.1:8737", output = "contrast.json"] = process.argv.slice(2);
const paths = JSON.parse(readFileSync(new URL("../.generated/paths.json", import.meta.url)));
const routes = process.env.CONTRAST_SAMPLE
  ? [
      "/",
      "/docs/",
      "/docs/components/",
      "/docs/installation/",
      "/docs/motion-and-feel/",
      "/docs/ota-updates/",
      "/docs/liquid-glass/",
      "/docs/components/switch/",
      "/de/docs/installation/",
      "/fr/docs/",
      "/pt-br/",
    ]
  : paths;
const jobs = ["light", "dark"].flatMap((theme) =>
  [1440, 390].flatMap((width) => routes.map((path) => ({ path, width, theme }))),
);
const totalJobs = jobs.length;
// Leave headroom for the local site server on smaller machines.
const workerCount = Math.min(3, totalJobs);
const maxAttempts = 3;
let completedJobs = 0;
const browser = await chromium.launch({ channel: "chrome" });
function audit() {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const colors = new Map(),
    styles = new WeakMap(),
    backs = new WeakMap();
  const css = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  };
  function color(value) {
    if (!colors.has(value)) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      colors.set(value, [r, g, b, a / 255]);
    }
    return colors.get(value);
  }
  function over(front, back) {
    return front
      .slice(0, 3)
      .map((v, i) => front[3] * v + (1 - front[3]) * back[i])
      .concat(1);
  }
  const canvas = color(css(document.body).backgroundColor);
  function background(el) {
    if (!el) return canvas;
    if (!backs.has(el))
      backs.set(el, over(color(css(el).backgroundColor), background(el.parentElement)));
    return backs.get(el);
  }
  function lum(rgb) {
    return rgb
      .slice(0, 3)
      .map((x) => x / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  const hex = (v) =>
    "#" +
    v
      .slice(0, 3)
      .map((n) => Math.round(n).toString(16).padStart(2, "0"))
      .join("");
  const minima = {},
    violations = [],
    counts = {};
  function pair(role, el, fg, bg, min, detail) {
    const a = lum(over(fg, bg)),
      b = lum(bg),
      ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const sample = {
      ratio,
      foreground: hex(fg),
      background: hex(bg),
      element: el.localName + "." + [...el.classList].slice(0, 2).join("."),
      detail: String(detail || el.textContent)
        .trim()
        .slice(0, 50),
    };
    counts[role] = (counts[role] || 0) + 1;
    if (!minima[role] || ratio < minima[role].ratio) minima[role] = sample;
    if (ratio < min && violations.length < 40) violations.push({ role, ...sample });
  }
  const mutedColors = ["--ink-2", "--ink-3"].map((name) => {
    const el = document.createElement("i");
    el.style.color = "var(" + name + ")";
    document.body.append(el);
    const value = getComputedStyle(el).color;
    el.remove();
    return value;
  });
  const selected = getComputedStyle(document.body, "::selection");
  pair(
    "selected text",
    document.body,
    color(selected.color),
    over(color(selected.backgroundColor), canvas),
    4.5,
    "selection",
  );
  for (const el of document.body.querySelectorAll("*")) {
    if (
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
      el.closest(
        ".visually-hidden,.sr-only,defs,script,style,[hidden],.skip-link:not(:focus),.sl-skip-link:not(:focus)",
      )
    )
      continue;
    const c = css(el),
      bg = background(el);
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0 && el.matches(":focus-visible"))
      pair(
        "focus ring",
        el,
        color(c.outlineColor),
        background(el.parentElement),
        3,
        "keyboard focus",
      );
    if (hasText) {
      const large = parseFloat(c.fontSize) >= (Number(c.fontWeight) >= 700 ? 18.67 : 24);
      const role = el.closest("pre,code")
        ? "code"
        : large
          ? "large"
          : el.closest("a")
            ? "link"
            : mutedColors.includes(c.color)
              ? "muted"
              : "body";
      pair(role, el, color(c.color), bg, 4.5);
    }
    if (el.matches("input[placeholder]"))
      pair(
        "placeholder",
        el,
        color(getComputedStyle(el, "::placeholder").color),
        bg,
        4.5,
        el.placeholder,
      );
    if (
      el.matches(
        "button,a,input:not([type=radio]),fieldset.segmented,.filter,.toc-inline,.category-index a",
      )
    ) {
      // A category row uses a text link. Its horizontal separator is shared with the next row.
      const edges = el.matches(".category-index a") ? [] : ["Top", "Left", "Right", "Bottom"];
      for (const edge of edges) {
        const border = color(c["border" + edge + "Color"]);
        if (parseFloat(c["border" + edge + "Width"]) > 0 && border[3] > 0.01) {
          const outside = background(el.parentElement);
          pair("control edge", el, border, outside, 3, edge + " outside");
          if (hex(border) !== hex(bg)) pair("control edge", el, border, bg, 3, edge + " inside");
          break;
        }
      }
    }
    if (el.matches("svg path,svg rect,svg circle") && !el.closest("defs")) {
      // These backgrounds cover connector lines so their labels remain legible.
      if (el.matches(".ota-figure rect.mask, .infra-figure :is(rect.infra-mask, rect.infra-node-mask)"))
        continue;
      const stroke = c.stroke !== "none",
        paint = stroke ? c.stroke : c.fill;
      if (paint === "none" || paint.startsWith("url(")) continue;
      let surface = bg;
      if (el.matches(".logo svg path")) surface = color(css(el.previousElementSibling).fill);
      if (el.matches(".glyph-glass path")) {
        const plate = el.previousElementSibling;
        surface = over([...color(css(plate).fill).slice(0, 3), Number(css(plate).fillOpacity)], bg);
      }
      const ink = [...color(paint)];
      ink[3] *= Number(stroke ? c.strokeOpacity : c.fillOpacity);
      pair("icon", el, ink, surface, 3, el.closest("svg")?.getAttribute("class") || paint);
    }
  }
  return {
    counts,
    minima,
    violations,
    overflow: document.documentElement.scrollWidth > innerWidth,
  };
}
const rows = [];
async function auditPage(page, job) {
  // Publish results only after every state passes through the audit.
  const pageRows = [];
  await page.setViewportSize({ width: job.width, height: 900 });
  await page.emulateMedia({ colorScheme: job.theme });
  await page.goto(base + job.path, { waitUntil: "domcontentloaded" });
  await page.locator("body[data-interactive]").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    (theme) => document.documentElement.classList.contains(theme),
    job.theme,
  );
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  async function inspect(state) {
    await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      );
    });
    pageRows.push({ ...job, state, ...(await page.evaluate(audit)) });
  }
  await inspect("initial");
  if (job.path === "/") {
    await page.locator("[name=material][value=opaque]").check({ force: true });
    await page.locator(".actions .action").first().focus();
    await inspect("keyboard focus");
    await page.locator(".actions .action").first().hover();
    await inspect("action hover");
    await page.mouse.down();
    await inspect("action active");
    await page.mouse.move(0, 0);
    await page.mouse.up();
  }
  if (job.path === "/docs/") {
    await page
      .getByRole("button", { name: /search/i })
      .first()
      .click();
    await page.getByRole("dialog").locator("input").fill("glass");
    await page.getByRole("dialog").getByText("Liquid Glass", { exact: true }).first().waitFor();
    await inspect("search");
    await page.keyboard.press("Escape");
    if (job.width === 390) {
      await page.getByRole("button", { name: "Open Sidebar" }).click();
      await inspect("mobile navigation");
    }
  }
  return pageRows;
}

async function worker() {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  context.setDefaultTimeout(30_000);
  try {
    let page = await context.newPage();
    while (jobs.length) {
      const job = jobs.shift();
      const label = `${job.path} (${job.theme}, ${job.width}px)`;
      for (let attempt = 1; ; attempt++) {
        try {
          rows.push(...(await auditPage(page, job)));
          break;
        } catch (error) {
          if (!(error instanceof errors.TimeoutError))
            throw new Error(`Contrast check failed for ${label}`, { cause: error });
          if (attempt === maxAttempts)
            throw new Error(`Contrast check timed out for ${label} after ${attempt} attempts`, {
              cause: error,
            });
          console.warn(
            `Contrast check ${label}, attempt ${attempt}/${maxAttempts} timed out. Retrying. ${error.message.split("\n")[0]}`,
          );
          await page.close();
          page = await context.newPage();
        }
      }
      completedJobs++;
      if (completedJobs % 100 === 0 || completedJobs === totalJobs)
        console.log(
          `Contrast checked ${completedJobs}/${totalJobs} page, theme and width combinations`,
        );
    }
  } finally {
    await context.close();
  }
}
try {
  console.log(`Checking contrast for ${totalJobs} combinations with ${workerCount} workers`);
  await Promise.all(Array.from({ length: workerCount }, worker));
} finally {
  await browser.close();
}
writeFileSync(output, JSON.stringify(rows, null, 2));
const issues = rows.filter((r) => r.violations.length || r.overflow);
console.log(rows.length + " states, " + issues.length + " with violations");
for (const row of issues.slice(0, 6))
  console.log(row.path, row.theme, row.width, row.violations.slice(0, 3));
process.exitCode = Number(issues.length > 0);
