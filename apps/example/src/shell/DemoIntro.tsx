import { createContext, useContext, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { catalog } from "nitro-blocks/catalog";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { deviceLocale } from "../device-locale";
import { updatesIntroTranslations, useStrings } from "../i18n";
import { extraIntros, whenToUse } from "../demos/intros";
import { isDemoVisible } from "../demos/registry";
import { launch } from "../launch";

const DemoSlug = createContext<string | null>(null);

/** Names the component a demo page belongs to, so the page can open with its intro. */
export function DemoSlugProvider({ slug, children }: { slug: string; children: ReactNode }) {
  return <DemoSlug.Provider value={slug}>{children}</DemoSlug.Provider>;
}

/**
 * The intro of the current component page: what it is and when to use it. The navigation bar
 * already shows the name, so the intro does not repeat it.
 */
export function useDemoIntro(): { name: string; what: string; when: string } | null {
  const slug = useContext(DemoSlug);
  const when = useStrings(whenToUse);
  const extra = useStrings(extraIntros);
  if (slug === null || !isDemoVisible(slug)) return null;
  const entry = catalog.find((candidate) => candidate.slug === slug);
  const name = entry?.name ?? extra[`${slug}.name` as keyof typeof extra];
  const locale = deviceLocale();
  if (name && slug === "updates" && locale !== "en") return { name, ...updatesIntroTranslations[locale] };
  const what = entry?.summary ?? extra[`${slug}.what` as keyof typeof extra];
  const use = when[slug as keyof typeof when];
  if (name === undefined || what === undefined || use === undefined) return null;
  return { name, what, when: use };
}

/**
 * The first block of every component page. `DemoPage` renders it on its own; a demo that owns
 * its scroll container renders it in that container's header.
 */
export function DemoIntro() {
  const { tokens } = useTheme();
  const intro = useDemoIntro();
  // Glass screenshots and interaction recordings start at a section, so they skip the intro.
  if (intro === null || launch.section) return null;
  return (
    <View layout={{ gap: tokens.spacing.xs }}>
      <Text {...textStyle(tokens, "body")}>{intro.what}</Text>
      <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{intro.when}</Text>
    </View>
  );
}
