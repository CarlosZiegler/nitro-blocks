import { useCallback, useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { ListRow, ListSection } from "nitro-blocks/list-row";
import {
  SwipeActions,
  swipeActionsGroupPrimitive,
  swipeActionsPrimitive,
  type SwipeAction,
  type SwipeEdge,
} from "nitro-blocks/swipe-actions";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    inboxTitle: "Example",
    inboxDescription:
      "A mailbox. Swipe leading to mark read or pin, trailing to archive or delete. Full swipe triggers the first action.",
    unreadAction: "Unread",
    readAction: "Read",
    pinAction: "Pin",
    unpinAction: "Unpin",
    archiveAction: "Archive",
    deleteAction: "Delete",
    pinnedTag: "Pinned · ",
    unreadTag: "Unread · ",
    statusNone: "Last action: none ({count} messages)",
    statusLast: "Last action: {action} on {sender} ({count} left)",
    restoreInbox: "Restore inbox",
    variantsTitle: "Variants",
    variantsDescription: "Soft semantic fills with small tiles, and filled tiles with a large width.",
    softLabel: "Release notes draft",
    softDescription: "Soft semantic fills, small tile width",
    largeLabel: "Quarterly roadmap",
    largeDescription: "Filled semantic tiles, large tile width",
    snoozeAction: "Snooze",
    disabledTitle: "States",
    statesDescription: "A disabled row ignores swipes and offers no custom actions.",
    disabledLabel: "Locked legal notice",
    disabledDescription: "Swipe gestures and custom actions are disabled",
    controllerTitle: "Controller",
    controllerDescription:
      "The screen owns the open edge, and the api opens, closes and triggers actions through the same path as touch.",
    controlledRow: "Design system digest",
    controlledDescription: "Open edge: {edge}",
    openLeading: "Open leading",
    openTrailing: "Open trailing",
    closeRow: "Close",
    triggerArchive: "Trigger archive",
    overflowLabel: "More actions",
    moveAction: "Move",
    flagAction: "Flag",
    forwardAction: "Forward",
    replyAction: "Reply",
    printAction: "Print",
    muteAction: "Mute",
    closeAll: "Close all in inbox",
  },
});

interface MailMessage {
  id: string;
  sender: string;
  subject: string;
  time: string;
  unread: boolean;
  pinned: boolean;
}

const INITIAL_MESSAGES: MailMessage[] = [
  { id: "m1", sender: "Maya Chen", subject: "Weekly design review notes", time: "09:42", unread: true, pinned: true },
  { id: "m2", sender: "Alex Rivera", subject: "Infrastructure budget sign-off", time: "08:15", unread: true, pinned: false },
  { id: "m3", sender: "Nora Lind", subject: "Invoice #4082 ready for export", time: "Yesterday", unread: false, pinned: false },
  { id: "m4", sender: "Sam Patel", subject: "Release checklist updated", time: "Yesterday", unread: false, pinned: false },
  { id: "m5", sender: "Lucas Weber", subject: "Itinerary confirmation", time: "Mon", unread: false, pinned: false },
];

export default function SwipeActionsDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [messages, setMessages] = useState<MailMessage[]>(INITIAL_MESSAGES);
  const [lastEvent, setLastEvent] = useState<{ action: string; sender: string } | null>(null);
  const [openEdge, setOpenEdge] = useState<SwipeEdge>("none");

  const inboxGroupApi = useMemo(() => swipeActionsGroupPrimitive.createApi(), []);
  const controlledApi = useMemo(() => swipeActionsPrimitive.createApi(), []);

  const removeMessage = useCallback((id: string) => {
    setMessages((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleMessageAction = useCallback(
    (msg: MailMessage, actionId: string) => {
      if (actionId === "toggle-read") {
        setMessages((prev) =>
          prev.map((item) => (item.id === msg.id ? { ...item, unread: !item.unread } : item)),
        );
        setLastEvent({ action: msg.unread ? s.readAction : s.unreadAction, sender: msg.sender });
      } else if (actionId === "toggle-pin") {
        setMessages((prev) =>
          prev.map((item) => (item.id === msg.id ? { ...item, pinned: !item.pinned } : item)),
        );
        setLastEvent({ action: msg.pinned ? s.unpinAction : s.pinAction, sender: msg.sender });
      } else if (actionId === "archive") {
        setLastEvent({ action: s.archiveAction, sender: msg.sender });
      } else if (actionId === "delete") {
        setLastEvent({ action: s.deleteAction, sender: msg.sender });
      }
    },
    [s],
  );

  const softTrailing = useMemo<SwipeAction[]>(
    () => [
      { id: "snooze", label: s.snoozeAction, icon: "bell.slash", tone: "warning" },
      { id: "archive", label: s.archiveAction, icon: "archivebox", tone: "accent" },
    ],
    [s],
  );

  const controlledLeading = useMemo<SwipeAction[]>(
    () => [{ id: "read", label: s.readAction, icon: "envelope.open", tone: "accent" }],
    [s],
  );
  const controlledTrailing = useMemo<SwipeAction[]>(
    () => [
      { id: "archive", label: s.archiveAction, icon: "archivebox", tone: "accent" },
      { id: "delete", label: s.deleteAction, icon: "trash", destructive: true, collapseOnTrigger: false },
      { id: "pin", label: s.pinAction, icon: "pin" },
      { id: "snooze", label: s.snoozeAction, icon: "bell.slash" },
      { id: "move", label: s.moveAction, icon: "folder" },
      { id: "flag", label: s.flagAction, icon: "flag" },
      { id: "forward", label: s.forwardAction, icon: "arrowshape.turn.up.right" },
      { id: "reply", label: s.replyAction, icon: "arrowshape.turn.up.left" },
      { id: "print", label: s.printAction, icon: "printer" },
      { id: "mute", label: s.muteAction, icon: "speaker.slash" },
    ],
    [s],
  );

  return (
    <DemoPage>
      <DemoSection title={s.inboxTitle} description={s.inboxDescription}>
        <SwipeActions.Group api={inboxGroupApi}>
          <ListSection.Root>
            {messages.map((msg) => {
              const leadingActions: SwipeAction[] = [
                {
                  id: "toggle-read",
                  label: msg.unread ? s.readAction : s.unreadAction,
                  icon: msg.unread ? "envelope.open" : "envelope.badge",
                  tone: "accent",
                },
                {
                  id: "toggle-pin",
                  label: msg.pinned ? s.unpinAction : s.pinAction,
                  icon: msg.pinned ? "pin.slash" : "pin",
                  tone: "warning",
                },
              ];
              const trailingActions: SwipeAction[] = [
                {
                  id: "archive",
                  label: s.archiveAction,
                  icon: "archivebox",
                  tone: "accent",
                  collapseOnTrigger: true,
                },
                {
                  id: "delete",
                  label: s.deleteAction,
                  icon: "trash",
                  destructive: true,
                },
              ];
              const prefix = `${msg.pinned ? s.pinnedTag : ""}${msg.unread ? s.unreadTag : ""}`;
              return (
                <SwipeActions.Root
                  key={msg.id}
                  label={`${msg.sender}: ${msg.subject}`}
                  leading={leadingActions}
                  trailing={trailingActions}
                  onAction={(actionId) => handleMessageAction(msg, actionId)}
                  onCollapseComplete={() => removeMessage(msg.id)}
                >
                  <ListRow.Root
                    itemKey={msg.id}
                    label={msg.sender}
                    description={`${prefix}${msg.subject}`}
                    detail={msg.time}
                    icon={msg.unread ? "envelope.badge" : "envelope.open"}
                    iconTint={msg.unread ? "accent" : "success"}
                    onPress={() => handleMessageAction(msg, "toggle-read")}
                  />
                </SwipeActions.Root>
              );
            })}
          </ListSection.Root>
        </SwipeActions.Group>

        <View layout={{ gap: tokens.spacing.sm }}>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {lastEvent
              ? format(s.statusLast, {
                  action: lastEvent.action,
                  sender: lastEvent.sender,
                  count: messages.length,
                })
              : format(s.statusNone, { count: messages.length })}
          </Text>
          <DemoRow>
            <Button.Root
              label={s.closeAll}
              size="sm"
              variant="secondary"
              onPress={() => inboxGroupApi.current?.closeAll("api")}
            />
            {messages.length < INITIAL_MESSAGES.length ? (
              <Button.Root
                label={s.restoreInbox}
                size="sm"
                variant="secondary"
                onPress={() => {
                  setMessages(INITIAL_MESSAGES);
                  setLastEvent(null);
                }}
              />
            ) : null}
          </DemoRow>
        </View>
      </DemoSection>

      <DemoSection title={s.variantsTitle} description={s.variantsDescription}>
        <SwipeActions.Group>
          <ListSection.Root>
            <SwipeActions.Root
              label={s.softLabel}
              variant="soft"
              size="sm"
              trailing={softTrailing}
            >
              <ListRow.Root itemKey="soft" label={s.softLabel} description={s.softDescription} />
            </SwipeActions.Root>
            <SwipeActions.Root
              label={s.largeLabel}
              variant="filled"
              size="lg"
              trailing={softTrailing}
            >
              <ListRow.Root itemKey="large" label={s.largeLabel} description={s.largeDescription} />
            </SwipeActions.Root>
          </ListSection.Root>
        </SwipeActions.Group>
      </DemoSection>

      <DemoSection title={s.disabledTitle} description={s.statesDescription}>
        <ListSection.Root>
          <SwipeActions.Root label={s.disabledLabel} trailing={softTrailing} disabled>
            <ListRow.Root itemKey="disabled" label={s.disabledLabel} description={s.disabledDescription} disabled />
          </SwipeActions.Root>
        </ListSection.Root>
      </DemoSection>

      <DemoSection title={s.controllerTitle} description={s.controllerDescription}>
        <ListSection.Root>
          <SwipeActions.Root
            label={s.controlledRow}
            overflowLabel={s.overflowLabel}
            leading={controlledLeading}
            trailing={controlledTrailing}
            openEdge={openEdge}
            onOpenChange={setOpenEdge}
            onAction={(id) => {
              const action = [...controlledLeading, ...controlledTrailing].find((item) => item.id === id);
              if (action) setLastEvent({ action: action.label, sender: s.controlledRow });
            }}
            api={controlledApi}
          >
            <ListRow.Root
              itemKey="controlled"
              label={s.controlledRow}
              description={format(s.controlledDescription, { edge: openEdge })}
            />
          </SwipeActions.Root>
        </ListSection.Root>
        <DemoRow>
          <Button.Root
            label={s.openLeading}
            size="sm"
            variant="secondary"
            onPress={() => {
              controlledApi.current?.open("leading", "api");
            }}
          />
          <Button.Root
            label={s.openTrailing}
            size="sm"
            variant="secondary"
            onPress={() => {
              controlledApi.current?.open("trailing", "api");
            }}
          />
          <Button.Root
            label={s.closeRow}
            size="sm"
            variant="secondary"
            onPress={() => {
              controlledApi.current?.close("api");
            }}
          />
          <Button.Root
            label={s.triggerArchive}
            size="sm"
            variant="secondary"
            onPress={() => {
              controlledApi.current?.trigger("archive", "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
