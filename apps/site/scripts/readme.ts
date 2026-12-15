/**
 * Family READMEs are written for GitHub and rendered here as component pages. The page header
 * comes from the catalog, so the README's own `# Title` is dropped during Markdown processing,
 * and relative links are pointed at the matching public docs page.
 */
export type ReadmeHeading = { depth: number; slug: string; text: string };

const componentsPath = "/packages/nitro-blocks/src/components/";

/** A README is a placeholder when it is missing, empty or holds nothing beyond a title. */
export function isPlaceholder(body: string | undefined): boolean {
  if (!body || body.trim() === "") return true;
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return lines.length === 0 || (lines.length === 1 && /^#\s+\S/.test(lines[0] ?? ""));
}

export function rewriteHref(href: string, slug: string, knownSlugs: ReadonlySet<string>): string {
  if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href) || href.startsWith("/")) return href;
  const resolved = new URL(href, `https://repo.invalid${componentsPath}${slug}/`);
  const match = resolved.pathname.match(
    /^\/packages\/nitro-blocks\/src\/components\/([^/]+)\/?(README\.md)?$/,
  );
  if (match?.[1] && knownSlugs.has(match[1]))
    return `/docs/components/${match[1]}/${resolved.hash}`;
  throw new Error(`No public destination for ${href} in the ${slug} README`);
}

export function readmeHeadings(headings: ReadmeHeading[] | undefined): ReadmeHeading[] {
  return (headings ?? []).filter((heading) => heading.depth === 2 || heading.depth === 3);
}
