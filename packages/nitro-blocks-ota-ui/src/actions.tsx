import { useMemo } from "react";
import { action, noArgs, useAgentControl, type AgentAction } from "nitro-blocks/agent";
import { Button, type ButtonStyles } from "nitro-blocks/button";
import { Progress } from "nitro-blocks/progress";
import { useTheme } from "nitro-blocks/theme";
import { View } from "nitro-ui-renderer";
import { canDismissUpdate, type OtaAction, type OtaActionDetails } from "./machine";
import { statusText } from "./presentation";
import { useOtaUpdate } from "./provider";

type Update = ReturnType<typeof useOtaUpdate>;

function restartConfirmation(labels: Update["labels"], rollback: boolean) {
  const message = (rollback && labels.rollback?.restartPrompt) || labels.restartPrompt;
  return { message, approveLabel: labels.restart, cancelLabel: labels.later };
}

function primaryAction(update: Update): "check" | "download" | "restart" | undefined {
  if (update.status?.enabled === false) return;
  switch (update.phase) {
    case "available":
      return "download";
    case "ready":
      return "restart";
    case "error":
      return update.failure ?? "check";
    case "idle":
    case "upToDate":
      return "check";
  }
}

export function OtaUpdateAgent({ agentId }: { agentId?: string }) {
  const update = useOtaUpdate();
  const { labels, failure, check, download, restart, dismiss } = update;
  const rollback = !!update.update?.rollbackTo;
  const primary = primaryAction(update);
  const canDismiss = canDismissUpdate(update);
  const actions = useMemo(() => {
    const methods = { check, download, restart, dismiss };
    const actions: Record<string, AgentAction> = {};
    const register = (name: OtaAction) =>
      action(
        noArgs,
        (_, source) => methods[name]({ source, reason: failure === name ? "retry" : "manual" }),
        name === "restart" ? restartConfirmation(labels, rollback) : undefined,
      );
    if (primary) actions[primary] = register(primary);
    if (primary === "download" || primary === "restart") actions.check = register("check");
    if (canDismiss) actions.dismiss = register("dismiss");
    return actions;
  }, [canDismiss, check, dismiss, download, failure, labels, primary, restart, rollback]);
  useAgentControl(agentId, {
    component: "OtaUpdate",
    role: "status",
    name: update.labels.title,
    value: statusText(update),
    state: {
      busy: update.phase === "checking" || update.phase === "downloading" || update.phase === "applying",
    },
    actions,
  });
  return null;
}

export function UpdateProgress({ update }: { update: Update }) {
  if (update.phase !== "downloading") return null;
  const { labels, progress, direction } = update;
  return (
    <Progress.Root
      size="md"
      label={labels.states.downloading}
      value={progress === undefined ? undefined : progress * 100}
      valueText={progress === undefined ? undefined : labels.formatProgress(progress)}
    >
      {progress === undefined ? (
        <Progress.Indicator />
      ) : (
        <>
          <View layout={{ alignSelf: direction === "rtl" ? "flex-start" : "flex-end" }}>
            <Progress.Value />
          </View>
          <Progress.Track />
        </>
      )}
    </Progress.Root>
  );
}

const actionStyles: ButtonStyles = {
  root: ({ tokens }) => ({ layout: { paddingVertical: tokens.spacing.sm } }),
  label: () => ({ layout: { flexShrink: 1 }, text: { numberOfLines: 0, textAlign: "center" } }),
};

const actionLayout = { minHeight: 44, minWidth: 44, maxWidth: "100%", flexShrink: 0 } as const;

export function UpdateActions({
  update,
  dismiss,
  onDetails,
}: {
  update: Update;
  dismiss?: boolean;
  onDetails?(): void;
}) {
  const { tokens } = useTheme();
  const { labels, direction } = update;
  const primary = primaryAction(update);
  const rollback = !!update.update?.rollbackTo;
  const primaryLabels = {
    check: labels.check,
    download: (rollback && labels.rollback?.prepare) || labels.download,
    restart: labels.restart,
  };
  const showLater = dismiss && canDismissUpdate(update);
  if (!primary && !showLater && !onDetails) return null;
  return (
    <View layout={{ gap: tokens.spacing.sm }}>
      {primary && (
        <Button.Root
          label={update.failure === primary ? labels.retry : primaryLabels[primary]}
          fullWidth
          layout={actionLayout}
          styles={actionStyles}
          confirm={primary === "restart" ? restartConfirmation(labels, rollback) : undefined}
          onPress={({ source }) => {
            const details: OtaActionDetails = {
              source,
              reason: update.failure === primary ? "retry" : "manual",
            };
            update[primary](details);
          }}
        />
      )}
      {(onDetails || showLater) && (
        <View
          layout={{
            flexDirection: direction === "rtl" ? "row-reverse" : "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: tokens.spacing.sm,
          }}
        >
          {onDetails && (
            <Button.Root
              label={labels.details}
              variant="secondary"
              layout={actionLayout}
              styles={actionStyles}
              onPress={onDetails}
            />
          )}
          {showLater && (
            <Button.Root
              label={labels.later}
              variant="ghost"
              layout={actionLayout}
              styles={actionStyles}
              onPress={({ source }) => {
                update.dismiss({ source, reason: "manual" });
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}
