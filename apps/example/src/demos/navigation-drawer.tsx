import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { NavigationDrawer, navigationDrawerPrimitive, type NavigationDrawerItem } from "nitro-blocks/navigation-drawer";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { FormAction, FormReadout } from "./forms/controls";

const catalog = defineStrings({ en: {
  example: "Example",
  swipe: "The mailboxes of a mail app in a modal drawer. Swipe in from the left edge, or use the menu button.",
  variants: "Variants",
  variantsNote: "The same drawer as a modal from the end edge, dismissible beside the content, and permanent.",
  controlled: "Controlled",
  controlledNote: "The open state lives in this screen's state, with the reason of the last change.",
  controller: "Controller",
  controllerNote: "The api opens, closes and selects through the same path as touch and the agent.",
  mailboxes: "Mailboxes", open: "Open mailboxes",
  inbox: "Inbox", starred: "Starred", sent: "Sent", drafts: "Drafts", trash: "Trash", labels: "Labels", work: "Work", travel: "Travel",
  unread: "{count} unread", account: "Amara Linden", showing: "Showing {mailbox}",
  end: "From the end edge", dismissible: "Dismissible beside the content", permanent: "Permanent",
  readout: "Open: {open} · Reason: {reason}", none: "none", yes: "yes", no: "no",
  openNow: "Open", closeNow: "Close", selectStarred: "Select Starred",
} });

/** A small screen the drawer navigates, sized like a phone section of the page. */
function Screen({ title, children }: { title: string; children?: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View layout={{ flex: 1, padding: tokens.spacing.md, gap: tokens.spacing.sm }}>
      {children}
      <Text {...textStyle(tokens, "title3")}>{title}</Text>
    </View>
  );
}

function Frame({ height = 420, children }: { height?: number; children: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View layout={{ height, borderWidth: 1 }}
      style={{ background: tokens.colors.background, borderColor: tokens.colors.border, cornerRadius: tokens.radius.card }}>
      {children}
    </View>
  );
}

export default function NavigationDrawerDemo() {
  const s = useStrings(catalog);
  const { tokens } = useTheme();
  const [mailbox, setMailbox] = useState("inbox");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | undefined>();
  const [api] = useState(navigationDrawerPrimitive.createApi);
  const items = useMemo<NavigationDrawerItem[]>(() => [
    { key: "inbox", label: s.inbox, icon: "tray", badge: 24, badgeLabel: format(s.unread, { count: 24 }) },
    { key: "starred", label: s.starred, icon: "star" },
    { key: "sent", label: s.sent, icon: "paperplane" },
    { key: "drafts", label: s.drafts, icon: "doc", badge: 2 },
    { key: "trash", label: s.trash, icon: "trash", disabled: true },
    { key: "work", label: s.work, icon: "tag", section: s.labels },
    { key: "travel", label: s.travel, icon: "airplane", section: s.labels },
  ], [s]);
  const name = items.find((item) => item.key === mailbox)?.label ?? mailbox;
  const header = <Text {...textStyle(tokens, "headline")}>{s.account}</Text>;
  const caption = textStyle(tokens, "footnote", tokens.colors.muted);
  const common = { label: s.mailboxes, items, value: mailbox, onValueChange: setMailbox, safeArea: false, header };
  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.swipe}>
        <Frame>
          <NavigationDrawer.Root {...common} mode="modal" width={280}>
            <Screen title={format(s.showing, { mailbox: name })}>
              <NavigationDrawer.Trigger label={s.open} />
            </Screen>
          </NavigationDrawer.Root>
        </Frame>
      </DemoSection>
      <DemoSection title={s.variants} description={s.variantsNote}>
        <Text {...caption}>{s.end}</Text>
        <Frame height={360}>
          <NavigationDrawer.Root {...common} mode="modal" side="end" width={260}>
            <Screen title={format(s.showing, { mailbox: name })}>
              <View layout={{ alignSelf: "flex-end" }}><NavigationDrawer.Trigger label={s.open} /></View>
            </Screen>
          </NavigationDrawer.Root>
        </Frame>
        <Text {...caption}>{s.dismissible}</Text>
        <Frame height={360}>
          <NavigationDrawer.Root {...common} mode="dismissible" width={200}>
            <Screen title={format(s.showing, { mailbox: name })}>
              <NavigationDrawer.Trigger label={s.open} />
            </Screen>
          </NavigationDrawer.Root>
        </Frame>
        <Text {...caption}>{s.permanent}</Text>
        <Frame height={360}>
          <NavigationDrawer.Root {...common} mode="permanent" width={180} header={undefined}>
            <Screen title={format(s.showing, { mailbox: name })} />
          </NavigationDrawer.Root>
        </Frame>
      </DemoSection>
      <DemoSection title={s.controlled} description={s.controlledNote}>
        <Frame height={360}>
          <NavigationDrawer.Root {...common} mode="modal" width={260} api={api} open={open}
            onOpenChange={(next, details) => { setOpen(next); setReason(details.reason); }}>
            <Screen title={format(s.showing, { mailbox: name })}>
              <NavigationDrawer.Trigger label={s.open} />
            </Screen>
          </NavigationDrawer.Root>
        </Frame>
        <FormReadout>{format(s.readout, { open: open ? s.yes : s.no, reason: reason ?? s.none })}</FormReadout>
      </DemoSection>
      <DemoSection title={s.controller} description={s.controllerNote}>
        <DemoRow>
          <FormAction label={s.openNow} onPress={() => api.current?.open()} />
          <FormAction label={s.closeNow} onPress={() => api.current?.close()} />
          <FormAction label={s.selectStarred} onPress={() => api.current?.select("starred")} />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
