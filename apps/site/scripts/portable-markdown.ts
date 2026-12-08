import { communityLinkLabel, communityPosts } from "../content/community/posts";
import { groupedCatalog } from "../src/data/catalog";
import { shots } from "./media";
import type { IconGallery } from "./icons";
import { pathFor, type Language } from "../src/lib/languages";
import { cloudGalleryScreens, cloudScreenshotPath, cloudScreenshots, type CloudScreen } from "../src/lib/cloud-screenshots";
import { portableGuideVisual } from "./guide-visuals";

function linkMarkdown(post: (typeof communityPosts)[number], translate: (text: string) => string) {
  return "- [" + translate(communityLinkLabel[post.platform]) + "](" + post.url + ") — " + post.date;
}

export function portableMarkdown(
  body: string,
  slug: string,
  lang: Language,
  translate: (text: string) => string,
  icons: IconGallery,
) {
  const family = slug.split("/")[1];
  const appearance = { light: "Light", dark: "Dark", glass: "Liquid Glass" };
  const screenshotMarkdown = (screen: CloudScreen) =>
    `![${translate(cloudScreenshots[screen])}](${cloudScreenshotPath(screen, "light", "desktop")})`;
  let fence = false;
  return body
    .split("\n")
    .map((line) => {
      if (line.startsWith("```")) {
        fence = !fence;
        return line;
      }
      if (fence) return line;
      if (line.startsWith("<")) {
        const visual = portableGuideVisual(line, translate);
        if (visual !== undefined) return visual;
        const screenshot = line.match(/^<CloudScreenshot screen="([\w-]+)" \/>$/);
        if (screenshot) return screenshotMarkdown(screenshot[1] as CloudScreen);
        if (line === "<CloudScreenshotGallery />")
          return cloudGalleryScreens.map(screenshotMarkdown).join("\n\n");
      }
      if (line === "<CommunityVoices />")
        return communityPosts.map((post) => linkMarkdown(post, translate)).join("\n");
      if (line === "<Catalog />")
        return groupedCatalog
          .map(
            (group) =>
              "## " +
              translate(group.title) +
              "\n\n" +
              group.entries
                .map(
                  (entry) =>
                    "- [" +
                    entry.name +
                    "](" +
                    pathFor(lang, "/docs/components/" + entry.slug + "/") +
                    ") — " +
                    translate(entry.summary),
                )
                .join("\n"),
          )
          .join("\n\n");
      if (line === "<IconGallery />")
        return [
          "### " + translate("Available on iOS and Android"),
          "",
          "| " +
            translate("SF Symbol") +
            " | " +
            translate("Also") +
            " | " +
            translate("Android glyph") +
            " |",
          "| --- | --- | --- |",
          ...icons.glyphs.map(
            (g) =>
              "| `" +
              g.symbol +
              "` | " +
              (g.aliases.map((a) => "`" + a + "`").join(", ") || "—") +
              " | `" +
              g.glyph +
              "` |",
          ),
          "",
          "### " + translate("iOS only"),
          "",
          translate(
            "These names appear in the kit's docs and example app but have no kit glyph. On Android they render nothing unless you pass `fallback`.",
          ),
          "",
          icons.iosOnly.map((s) => "`" + s.symbol + "`").join(", "),
        ].join("\n");
      if (line === "<GlassComparison />")
        return `- [${translate("Liquid Glass")}](/shots/glass-surface-glass.webp)\n- [${translate("Opaque fallback")}](/shots/glass-surface-light.webp)`;
      if (line === "<AppearancePreview />")
        return shots(family)
          .map((shot) => "- [" + translate(appearance[shot.appearance]) + "](" + shot.src + ")")
          .join("\n");
      return line
        .replace(/^(#{2,6} .+) \[#[^\]]+\]$/, "$1")
        .replaceAll("&#123;", "{")
        .replaceAll("&#125;", "}")
        .replaceAll("&lt;", "<");
    })
    .join("\n")
    .trim();
}
