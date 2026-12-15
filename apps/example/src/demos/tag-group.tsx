import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { TagGroup, tagGroupPrimitive, type TagGroupItem } from "nitro-blocks/tag-group";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    overviewTitle: "Example",
    overviewDescription: "The topics a person follows, and the removable filters of an inbox. Tags wrap onto new lines.",
    topicsLabel: "Topics",
    topicsHint: "Select one or more areas to follow",
    filtersLabel: "Active filters (removable)",
    restoreFilters: "Restore filters",
    priorityLabel: "Priority",
    variantsTitle: "Variants",
    variantsDescription: "Single selection for a priority, then primary, tertiary and soft tags across colors.",
    primaryLabel: "Primary tags",
    tertiaryLabel: "Tertiary tags",
    successLabel: "Success tags",
    dangerLabel: "Danger tags",
    done: "Done",
    blocked: "Blocked",
    staticLabel: "Read-only labels",
    groupDisabledLabel: "Disabled group",
    sizesTitle: "Sizes",
    smallLabel: "Small tags",
    largeLabel: "Large tags",
    statesTitle: "States",
    statesDescription: "A disabled tag, a disabled group, and display-only tags that take no selection.",
    platformsLabel: "Target platforms",
    controlledTitle: "Controlled",
    controlledDescription: "The selected keys live in this screen's state.",
    skillsLabel: "Selected languages",
    readout: "Selected keys: {keys}",
    noneSelected: "none",
    controllerTitle: "Controller",
    controllerDescription: "The api toggles and selects tags through the same path as touch and the agent.",
    channelsLabel: "Release channels",
    toggleBeta: "Toggle Beta",
    selectNightly: "Select Nightly",
    design: "Design",
    engineering: "Engineering",
    mobile: "Mobile",
    accessibility: "Accessibility",
    performance: "Performance",
    unread: "Unread",
    assigned: "Assigned",
    urgent: "Urgent",
    removeUnread: "Remove Unread",
    removeAssigned: "Remove Assigned",
    removeUrgent: "Remove Urgent",
    low: "Low",
    normal: "Normal",
    high: "High",
    ios: "iOS",
    android: "Android",
    web: "Web",
    swift: "Swift",
    kotlin: "Kotlin",
    typescript: "TypeScript",
    stable: "Stable",
    beta: "Beta",
    nightly: "Nightly",
  },
});

export default function TagGroupDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const initialFilters: TagGroupItem[] = useMemo(
    () => [
      { value: "unread", label: s.unread, icon: "envelope.badge", removeLabel: s.removeUnread },
      { value: "assigned", label: s.assigned, icon: "person.fill", removeLabel: s.removeAssigned },
      { value: "urgent", label: s.urgent, icon: "flame.fill", removeLabel: s.removeUrgent },
    ],
    [s],
  );
  const [filters, setFilters] = useState<TagGroupItem[]>(initialFilters);
  const [languages, setLanguages] = useState<readonly string[]>(["swift", "typescript"]);
  const api = useMemo(() => tagGroupPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.overviewTitle} description={s.overviewDescription}>
        <TagGroup.Root
          label={s.topicsLabel}
          hint={s.topicsHint}
          selectionMode="multiple"
          defaultValue={["mobile", "accessibility"]}
        >
          <TagGroup.Tag value="design" label={s.design} icon="paintbrush" />
          <TagGroup.Tag value="engineering" label={s.engineering} icon="hammer" />
          <TagGroup.Tag value="mobile" label={s.mobile} icon="iphone" />
          <TagGroup.Tag value="accessibility" label={s.accessibility} icon="accessibility" />
          <TagGroup.Tag value="performance" label={s.performance} icon="bolt.fill" />
        </TagGroup.Root>

        <View layout={{ gap: tokens.spacing.sm }}>
          <TagGroup.Root
            label={s.filtersLabel}
            variant="soft"
            color="accent"
            selectionMode="multiple"
            defaultValue={["unread"]}
            items={filters}
            onRemove={(key) => setFilters((prev) => prev.filter((item) => item.value !== key))}
          />
          {filters.length < initialFilters.length ? (
            <DemoRow>
              <Button.Root
                label={s.restoreFilters}
                size="sm"
                variant="secondary"
                onPress={() => setFilters(initialFilters)}
              />
            </DemoRow>
          ) : null}
        </View>
      </DemoSection>

      <DemoSection title={s.variantsTitle} description={s.variantsDescription}>
        <TagGroup.Root
          label={s.priorityLabel}
          selectionMode="single"
          variant="soft"
          color="warning"
          defaultValue={["normal"]}
        >
          <TagGroup.Tag value="low" label={s.low} />
          <TagGroup.Tag value="normal" label={s.normal} />
          <TagGroup.Tag value="high" label={s.high} />
        </TagGroup.Root>
        <View layout={{ gap: tokens.spacing.md }}>
          <TagGroup.Root label={s.primaryLabel} variant="primary" color="accent" selectionMode="single" defaultValue={["ios"]}>
            <TagGroup.Tag value="ios" label={s.ios} />
            <TagGroup.Tag value="android" label={s.android} />
          </TagGroup.Root>
          <TagGroup.Root label={s.tertiaryLabel} variant="tertiary" selectionMode="single" defaultValue={["ios"]}>
            <TagGroup.Tag value="ios" label={s.ios} />
            <TagGroup.Tag value="android" label={s.android} />
          </TagGroup.Root>
          <TagGroup.Root label={s.successLabel} variant="soft" color="success" selectionMode="single" defaultValue={["done"]}>
            <TagGroup.Tag value="done" label={s.done} icon="checkmark" />
            <TagGroup.Tag value="ios" label={s.ios} />
          </TagGroup.Root>
          <TagGroup.Root label={s.dangerLabel} variant="soft" color="danger" selectionMode="single" defaultValue={["blocked"]}>
            <TagGroup.Tag value="blocked" label={s.blocked} icon="xmark.octagon" />
            <TagGroup.Tag value="ios" label={s.ios} />
          </TagGroup.Root>
        </View>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.md }}>
          <TagGroup.Root label={s.smallLabel} size="sm" selectionMode="multiple" defaultValue={["ios"]}>
            <TagGroup.Tag value="ios" label={s.ios} />
            <TagGroup.Tag value="android" label={s.android} />
          </TagGroup.Root>
          <TagGroup.Root label={s.largeLabel} size="lg" selectionMode="multiple" defaultValue={["ios"]}>
            <TagGroup.Tag value="ios" label={s.ios} />
            <TagGroup.Tag value="android" label={s.android} />
          </TagGroup.Root>
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <TagGroup.Root
          label={s.platformsLabel}
          selectionMode="multiple"
          defaultValue={["ios"]}
          disabledKeys={["web"]}
        >
          <TagGroup.Tag value="ios" label={s.ios} />
          <TagGroup.Tag value="android" label={s.android} />
          <TagGroup.Tag value="web" label={s.web} />
        </TagGroup.Root>
        <TagGroup.Root label={s.groupDisabledLabel} selectionMode="multiple" defaultValue={["ios"]} disabled>
          <TagGroup.Tag value="ios" label={s.ios} />
          <TagGroup.Tag value="android" label={s.android} />
        </TagGroup.Root>
        <TagGroup.Root label={s.staticLabel} selectionMode="none">
          <TagGroup.Tag value="swift" label={s.swift} />
          <TagGroup.Tag value="kotlin" label={s.kotlin} />
          <TagGroup.Tag value="typescript" label={s.typescript} />
        </TagGroup.Root>
      </DemoSection>

      <DemoSection title={s.controlledTitle} description={s.controlledDescription}>
        <TagGroup.Root
          label={s.skillsLabel}
          selectionMode="multiple"
          value={languages}
          onValueChange={setLanguages}
        >
          <TagGroup.Tag value="swift" label={s.swift} />
          <TagGroup.Tag value="kotlin" label={s.kotlin} />
          <TagGroup.Tag value="typescript" label={s.typescript} />
        </TagGroup.Root>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.readout, {
            keys: languages.length > 0 ? languages.join(", ") : s.noneSelected,
          })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle} description={s.controllerDescription}>
        <TagGroup.Root
          label={s.channelsLabel}
          selectionMode="multiple"
          defaultValue={["stable"]}
          api={api}
        >
          <TagGroup.Tag value="stable" label={s.stable} />
          <TagGroup.Tag value="beta" label={s.beta} />
          <TagGroup.Tag value="nightly" label={s.nightly} />
        </TagGroup.Root>
        <DemoRow>
          <Button.Root
            label={s.toggleBeta}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.toggle("beta", "api");
            }}
          />
          <Button.Root
            label={s.selectNightly}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.select("nightly", "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
