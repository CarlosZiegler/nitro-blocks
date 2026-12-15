import type { ReactNode } from "react";
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { buttonStyles } from "nitro-blocks/button";
import { Icon } from "nitro-blocks/icon";
import { ListRow, ListSection, useListRowPart, type ListRowStyles } from "nitro-blocks/list-row";
import { Sheet, type SheetActions, type SheetStyles } from "nitro-blocks/sheet";
import { Semantics } from "nitro-blocks/semantics";
import { Text } from "nitro-blocks/text";
import type { Controller } from "nitro-blocks/core";
import { useTheme } from "nitro-blocks/theme";
import { OtaUpdateAgent, UpdateActions, UpdateProgress } from "./actions";
import { rollbackNotice, statusIcon, statusText } from "./presentation";
import { useOtaUpdate } from "./provider";
import { changelogGroups } from "./release";
import { UpdateHeading } from "./update-heading";

function BackwardChevron() {
  const { layout, style, text } = useListRowPart({}, "accessory");
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Icon symbol="chevron.left" size={text?.fontSize} color={text?.color} />
    </Semantics>
  );
}

export interface OtaUpdateStatusRowProps {
  onPress?(): void;
  agentId?: string;
}

const rowStyles: ListRowStyles = {
  title: () => ({ text: { textAlign: "start" } }),
  description: () => ({ text: { textAlign: "start" } }),
};

export function OtaUpdateStatusRow({ onPress, agentId = "ota-update" }: OtaUpdateStatusRowProps) {
  const update = useOtaUpdate();
  const { symbol, tint } = statusIcon(update);
  const rtl = update.direction === "rtl";
  const title = update.labels.title;
  const description = statusText(update);
  return (
    <>
      <ListRow.Root
        itemKey={agentId}
        label={title}
        description={description}
        icon={symbol}
        iconTint={tint}
        accessory={onPress && !rtl ? "chevron" : undefined}
        styles={rtl ? rowStyles : undefined}
        layout={rtl ? { flexDirection: "row-reverse" } : undefined}
        onPress={onPress}
      >
        {rtl && (
          <>
            <ListRow.Icon symbol={symbol} tint={tint} />
            <ListRow.Content>
              <ListRow.Title>{title}</ListRow.Title>
              <ListRow.Description>{description}</ListRow.Description>
            </ListRow.Content>
            {onPress && <BackwardChevron />}
          </>
        )}
      </ListRow.Root>
      <OtaUpdateAgent agentId={agentId} />
    </>
  );
}

export interface OtaUpdateSheetProps {
  route: { open(): void; close(): void };
  api?: Controller<SheetActions>;
  children: ReactNode;
}

const sheetStyles: SheetStyles = {
  content: () => ({ layout: { paddingBottom: 0 } }),
  handle: () => ({ layout: { marginBottom: 0 } }),
  title: () => ({ text: { textAlign: "start" } }),
  close: ({ tokens }) => {
    const button = { tokens, variant: "tertiary", size: "md", state: { disabled: false, busy: false } } as const;
    return {
      layout: { minHeight: Math.max(44, tokens.control.md) },
      style: buttonStyles.root?.(button).style,
      text: { ...buttonStyles.label?.(button).text, textAlign: "center", numberOfLines: 0 },
    };
  },
};

/** Wraps the navigator that owns the modal route. Render OtaUpdateSheetContent on that route. */
export function OtaUpdateSheet({ route, api, children }: OtaUpdateSheetProps) {
  const { labels } = useOtaUpdate();
  return (
    <Sheet.Root
      label={labels.details}
      title={labels.details}
      closeLabel={labels.close}
      route={route}
      api={api}
      variant="full"
      styles={sheetStyles}
    >
      {children}
    </Sheet.Root>
  );
}

export function OtaUpdateSheetContent() {
  const { tokens } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <Sheet.Content>
      <Sheet.Handle />
      <Sheet.Title />
      <OtaUpdateInfo />
      <View layout={{ paddingBottom: Math.max(bottom, tokens.spacing.lg) }}>
        <Sheet.Footer>
          <Sheet.Close />
        </Sheet.Footer>
      </View>
    </Sheet.Content>
  );
}

/** Scrollable details for the sheet or a standalone route. */
export function OtaUpdateInfo() {
  const state = useOtaUpdate();
  const { labels, update, status, direction } = state;
  const { colors, radius, spacing } = useTheme().tokens;
  const date = update?.createdAt ? new Date(update.createdAt) : undefined;
  const fields = {
    version: update?.version,
    updateId: update?.updateId ?? status?.launchUpdateId,
    date: date && Number.isFinite(date.getTime()) ? labels.formatDate(date) : undefined,
    size: update?.size !== undefined ? labels.formatSize(update.size) : undefined,
    channel: update?.channel ?? status?.channel,
  };
  const hasChanges = changelogGroups.some((group) => update?.changelog[group]?.length);
  return (
    <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="automatic">
      <ScrollViewContent layout={{ gap: spacing.lg, paddingBottom: spacing.md }}>
        <View
          layout={{ gap: spacing.md, padding: spacing.lg }}
          style={{
            background: colors.surfaceSecondary,
            cornerRadius: radius.card,
            cornerCurve: "continuous",
          }}
        >
          <UpdateHeading update={state} description={rollbackNotice(state)} />
          <UpdateProgress update={state} />
          <UpdateActions update={state} />
          <OtaUpdateAgent agentId="ota-update-details" />
        </View>
        {Object.values(fields).some(Boolean) && (
          <ListSection.Root rowStyles={rowStyles}>
            {(Object.keys(fields) as (keyof typeof fields)[]).map(
              (field) =>
                fields[field] && (
                  <ListRow.Root
                    key={field}
                    itemKey={field}
                    label={labels[field]}
                    description={fields[field]}
                  />
                ),
            )}
          </ListSection.Root>
        )}
        {update && (
          <View layout={{ gap: spacing.lg }}>
            <Text variant="title3" align="start" heading>
              {labels.notes}
            </Text>
            {update.message && <Text align="start">{update.message}</Text>}
            {!hasChanges && !update.message && <Text color="muted" align="start">{labels.noNotes}</Text>}
            {changelogGroups.map((group) => {
              const entries = update.changelog[group];
              if (!entries?.length) return null;
              return (
                <View key={group} layout={{ gap: spacing.xs }}>
                  <Text variant="subheadline" color="muted" weight="semibold" align="start" heading>
                    {labels.groups[group]}
                  </Text>
                  {entries.map((entry) => (
                    <View key={entry} layout={{ flexDirection: direction === "rtl" ? "row-reverse" : "row", gap: spacing.sm }}>
                      <Semantics accessibilityHidden>
                        <Text>{"•"}</Text>
                      </Semantics>
                      <Text layout={{ flexGrow: 1, flexShrink: 1 }} align="start">{entry}</Text>
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
        )}
      </ScrollViewContent>
    </ScrollView>
  );
}
