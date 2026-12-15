import { useCallback, useMemo, useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Menu, menuPrimitive, type MenuGroup } from "nitro-blocks/menu";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { usePressEcho } from "../shell/PressEcho";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "The actions of a draft: duplicate, sort and delete with a confirmation.",
    variants: "Variants",
    variantsNote: "Tap opens the menu from a button, as above; the long-press variant opens it from the content.",
    states: "States",
    statesNote: "A disabled menu button ignores touch, VoiceOver and the agent.",
    material: "Liquid Glass",
    controlled: "Controlled",
    controlledNote: "The checkmark of Sort by lives in this screen's state.",
    controller: "Controller",
    title: "Draft actions", more: "More actions",
    context: "Press and hold this draft", cancel: "Cancel", organize: "Organize",
    duplicate: "Duplicate", archives: "Archive", sort: "Sort by", date: "Last edited", name: "Name",
    protection: "Manage draft", remove: "Delete draft", removePrompt: "Permanently delete this draft?",
    disabled: "Menu unavailable", last: "Last action: {value}", none: "None",
    open: "Open action list",
  },
});

export default function MenuDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [sortKey, setSortKey] = useState("date");
  const [last, setLast] = useState<string>(t.none);
  const echo = usePressEcho();
  // The readout sits in one section; the echo shows the choice wherever the page is scrolled.
  const choose = useCallback((value: string) => {
    setLast(value);
    echo(value)();
  }, [echo]);
  const [api] = useState(menuPrimitive.createApi);
  const groups = useMemo<readonly MenuGroup[]>(() => [
    { label: t.organize, items: [
      { id: "duplicate", label: t.duplicate, icon: "plus.square.on.square", onPress: () => choose(t.duplicate) },
      { id: "archive", label: t.archives, icon: "archivebox", disabled: true, onPress() {} },
      { id: "sort", label: t.sort, icon: "arrow.up.arrow.down", items: [
        { id: "date", label: t.date, icon: "clock", selected: sortKey === "date", onPress: () => { setSortKey("date"); choose(t.date); } },
        { id: "name", label: t.name, icon: "textformat", selected: sortKey === "name", onPress: () => { setSortKey("name"); choose(t.name); } },
      ] },
    ] },
    { label: t.protection, items: [{
      id: "delete", label: t.remove, icon: "trash", destructive: true,
      confirm: { message: t.removePrompt, approveLabel: t.remove, cancelLabel: t.cancel },
      onPress: () => choose(t.remove),
    }] },
  ], [sortKey, t, choose]);
  const menu = { name: t.title, label: t.more, cancelLabel: t.cancel, groups };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <Menu.Root {...menu} />
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        <Menu.Root {...menu} variant="long-press" contextLabel={t.context}>
          <Menu.ContextTrigger />
        </Menu.Root>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote}>
        <Menu.Root {...menu} label={t.disabled} disabled />
      </DemoSection>
      <DemoSection title={t.material} backdrop>
        <Menu.Root {...menu} />
      </DemoSection>
      <DemoSection title={t.controlled} description={t.controlledNote}>
        <Menu.Root {...menu} />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{format(t.last, { value: last })}</Text>
      </DemoSection>
      <DemoSection title={t.controller}>
        <Menu.Root {...menu} api={api} />
        <Button.Root label={t.open} variant="secondary" onPress={() => { api.current?.open(); }} />
      </DemoSection>
    </DemoPage>
  );
}
