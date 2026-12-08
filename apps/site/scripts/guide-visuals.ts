import { statSync } from "node:fs";
import { pathFor, type Language } from "../src/lib/languages";
import { escapeMdxAttribute, renderGuideDiagram } from "./guide-diagrams";
import { clip, shot, type Appearance } from "./media";

const visual = /^<(Diagram|Figure|LinkCard|PlatformBadges)\s+([^\n]+)\s+\/>$/;
const attributes = (line: string) =>
  Object.fromEntries(
    Array.from(line.matchAll(/(\w+)="([^"]*)"/g), ([, key, value]) => [key, value]),
  );

function renderFigure(props: Record<string, string>, localize: (key: string) => string) {
  if (props.clip) {
    const media = clip(props.clip);
    if (!media?.poster || !media.size || statSync(`public${media.src}`).size >= 1_000_000) {
      throw new Error(
        `Guide clip requires a poster, dimensions and a file smaller than 1 MB: ${props.clip}`,
      );
    }
    const { width, height } = media.size;
    return `<Figure video="${media.src}" poster="${media.poster}" width={${width}} height={${height}} caption="${localize("caption")}" />`;
  }
  const [name, appearance] = props.shot.split(":");
  const light = shot(name, (appearance ?? "light") as Appearance);
  const dark = appearance ? undefined : shot(name, "dark");
  if (!light?.src.endsWith(".webp") || (dark && !dark.src.endsWith(".webp"))) {
    throw new Error(`Guide figure requires an optimized WebP screenshot: ${props.shot}`);
  }
  const { width, height } = light.size;
  if (dark && (dark.size.width !== width || dark.size.height !== height)) {
    throw new Error(`Guide screenshot pair must have matching dimensions: ${props.shot}`);
  }
  const darkProp = dark ? ` darkSrc="${dark.src}"` : "";
  return `<Figure src="${light.src}"${darkProp} width={${width}} height={${height}} alt="${localize("alt")}" caption="${localize("caption")}" />`;
}

export function localizeGuideVisual(
  line: string,
  translate: (text: string) => string,
  lang: Language,
) {
  const match = visual.exec(line);
  if (!match) return undefined;
  const [, component, source] = match;
  const props = attributes(source);
  const localize = (key: string) => escapeMdxAttribute(translate(props[key]));

  if (component === "Diagram") return renderGuideDiagram(props.name, translate);
  if (component === "Figure") return renderFigure(props, localize);
  if (component === "LinkCard") {
    const href = props.href.startsWith("/docs/") ? pathFor(lang, props.href) : props.href;
    return `<LinkCard href="${escapeMdxAttribute(href)}" icon="${props.icon}" title="${localize("title")}" description="${localize("description")}" />`;
  }
  const badges = ["ios", "android"].flatMap((key) =>
    props[key] ? [`${key}="${localize(key)}"`] : [],
  );
  return `<PlatformBadges ${badges.join(" ")} />`;
}

export function portableGuideVisual(line: string, translate: (text: string) => string) {
  if (/^<\/?(?:CardGrid|CompareTable|FileTree|Steps)>$/.test(line)) return "";
  if (line === "</Callout>") return "";
  const callout = /^<Callout kind="(note|tip|warning|danger)">$/.exec(line);
  if (callout) return `**${translate(callout[1][0].toUpperCase() + callout[1].slice(1))}**`;

  const match = /^<(Diagram|Figure|LinkCard|PlatformBadges)\s+([^>]+)>/.exec(line);
  if (!match) return undefined;
  const [, component, source] = match;
  const props = attributes(source);
  if (component === "Diagram") return `**${props.title}.** ${props.description}`;
  if (component === "LinkCard") return `- [${props.title}](${props.href}) — ${props.description}`;
  if (component === "PlatformBadges") {
    return [
      ["iOS", props.ios],
      ["Android", props.android],
    ]
      .filter(([, support]) => support)
      .map(([platform, support]) => `- **${platform}** — ${support}`)
      .join("\n");
  }
  return props.video
    ? `[${props.caption}](${props.video})`
    : `![${props.alt}](${props.src})\n\n${props.caption}`;
}
