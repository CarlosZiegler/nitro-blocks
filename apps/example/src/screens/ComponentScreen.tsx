import { useLayoutEffect, useState } from "react";
import { View } from "nitro-ui-renderer";
import { useNavigation, useRoute, type StackNavigationProp } from "nitro-ui-navigation";
import { AgentProvider, AgentScope, createAgentRegistry } from "nitro-blocks/agent";
import { Button } from "nitro-blocks/button";
import { EmptyState } from "nitro-blocks/empty-state";
import { useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { demos, immersiveDemos } from "../demos";
import { isDemoVisible } from "../demos/registry";
import { defineStrings, useStrings } from "../i18n";
import { ControlBar } from "../shell/ControlBar";
import { DemoSlugProvider } from "../shell/DemoIntro";
import { PressEchoProvider } from "../shell/PressEcho";
import { activeRegistry } from "../tour/registry-holder";

export const unavailableDemoStrings = defineStrings({
  en: { unavailable: "This demo is currently unavailable.", catalog: "Return to catalog" },
});

/** One component's examples, its agent registry and the floating theme controls. */
export function ComponentScreen({ slug }: { slug: string }) {
  const navigation = useNavigation<StackNavigationProp<CatalogRoutes>>();
  const route = useRoute();
  const { tokens } = useTheme();
  const t = useStrings(unavailableDemoStrings);
  const [registry] = useState(createAgentRegistry);
  const visible = isDemoVisible(slug);
  const Demo = demos[slug];

  useLayoutEffect(() => {
    if (!visible) return;
    const activate = () => {
      registry.setForeground(route.key);
      activeRegistry.set(registry);
    };
    const deactivate = () => {
      registry.setForeground(null);
      if (activeRegistry.get() === registry) activeRegistry.set(null);
    };
    if (navigation.isFocused()) activate();
    const focus = navigation.addListener("focus", activate);
    const blur = navigation.addListener("blur", deactivate);
    return () => {
      focus();
      blur();
      deactivate();
    };
  }, [navigation, registry, route.key, visible]);

  if (!visible) {
    return (
      <View
        layout={{ flex: 1, justifyContent: "center", paddingHorizontal: tokens.spacing.gutter }}
        style={{ background: tokens.colors.background }}
      >
        <EmptyState.Root
          title={t.unavailable}
          primary={<Button.Root label={t.catalog} onPress={() => navigation.popTo("Catalog")} />}
        />
      </View>
    );
  }

  return (
    <AgentProvider registry={registry} route={route.key}>
      <View layout={{ flex: 1 }} style={{ background: tokens.colors.background }}>
        <PressEchoProvider>
          <DemoSlugProvider slug={slug}>
            <AgentScope id={slug}>{Demo ? <Demo /> : null}</AgentScope>
          </DemoSlugProvider>
          {immersiveDemos.has(slug) ? null : <ControlBar />}
        </PressEchoProvider>
      </View>
    </AgentProvider>
  );
}
