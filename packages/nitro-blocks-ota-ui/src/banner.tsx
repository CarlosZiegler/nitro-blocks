import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ScrollView, ScrollViewContent, useRootContext, useSafeAreaInsets } from "nitro-ui-renderer";
import { AgentScope } from "nitro-blocks/agent";
import { Icon } from "nitro-blocks/icon";
import { announce, Semantics } from "nitro-blocks/semantics";
import { Toast, createToaster, type ToastStyles } from "nitro-blocks/toast";
import { useTheme } from "nitro-blocks/theme";
import { OtaUpdateAgent, UpdateActions, UpdateProgress } from "./actions";
import { rollbackNotice, statusText } from "./presentation";
import { useOtaUpdate } from "./provider";
import { UpdateHeading } from "./update-heading";

export interface OtaUpdateBannerProps {
  /** Preferred edge. Required updates use the bottom edge to keep the header accessible. */
  placement?: "top" | "bottom";
  /** Additional clearance from the rendered edge, for instance for a toolbar. */
  offset?: number;
  onDetails?(): void;
  /** Registers OTA actions on this route when it has no status row. */
  agentId?: string;
}

const promptId = "update";
const completionId = "update-completed";
const skipPromptAnnouncement = () => {};

const completionStyles: ToastStyles = {
  message: () => ({ layout: { flexGrow: 1, flexShrink: 1 }, text: { textAlign: "start" } }),
};

function bannerDescription(update: ReturnType<typeof useOtaUpdate>) {
  const status = statusText(update);
  if (update.critical && status !== update.labels.critical) return status;
  const notice = rollbackNotice(update);
  if (notice) return notice;
  if (update.phase === "available" && !update.restriction && update.update?.size) {
    return update.labels.formatSize(update.update.size);
  }
}

/** An overlay in the current native view. The toast host supplies presence motion and Reduce Motion. */
export function OtaUpdateBanner({
  placement = "top",
  offset = 0,
  onDetails,
  agentId,
}: OtaUpdateBannerProps) {
  const update = useOtaUpdate();
  const { labels, lastApplied } = update;
  const { tokens } = useTheme();
  const viewport = useRootContext();
  const insets = useSafeAreaInsets();
  const { getHeight, subscribe } = useMemo(
    () => ({
      getHeight: () => viewport.view.getFrame().height,
      subscribe: (onChange: () => void) => viewport.addOnSizeChangedListener(onChange).remove,
    }),
    [viewport],
  );
  const height = useSyncExternalStore(subscribe, getHeight);
  const [toaster] = useState(createToaster);
  const [completionToaster] = useState(createToaster);
  const visible = !!update.update && !update.dismissed;
  const lastVisible = useRef(update);
  const lastCompletion = useRef(lastApplied);
  useLayoutEffect(() => {
    if (visible) lastVisible.current = update;
  });
  const title = update.critical ? labels.critical : statusText(update);
  useLayoutEffect(() => {
    if (visible) {
      completionToaster.dismiss(completionId);
      toaster.show({ id: promptId, message: title, persistent: true });
    } else {
      toaster.dismiss(promptId);
    }
  }, [completionToaster, toaster, title, visible]);
  useLayoutEffect(() => {
    const previous = lastCompletion.current;
    lastCompletion.current = lastApplied;
    if (visible || !lastApplied || previous === lastApplied) return;
    completionToaster.show({
      id: completionId,
      message: lastApplied.rollback ? labels.states.upToDate : labels.installed ?? labels.states.upToDate,
      intent: "success",
    });
  }, [completionToaster, lastApplied, labels, visible]);

  const shown = visible ? update : lastVisible.current;
  const edge = shown.critical ? "bottom" : placement;
  const { colors, spacing } = tokens;
  const maxHeight = height > 0
    ? Math.max(0, height - insets.top - insets.bottom - offset - 2 * spacing.md)
    : undefined;
  const regionLayout = {
    [edge]: insets[edge] + spacing.md + offset,
    left: insets.left + spacing.gutter,
    right: insets.right + spacing.gutter,
  };
  return (
    <>
      {agentId && <OtaUpdateAgent agentId={agentId} />}
      <AgentScope id="ota-banner" discoverable={false}>
        <Toast.Region
          toaster={toaster}
          placement={edge}
          layout={regionLayout}
          dismissLabel={labels.close}
          onAnnounce={skipPromptAnnouncement}
          renderItem={(toast) => (
            <Toast.Item
              toast={toast}
              layout={{
                flexDirection: "column",
                alignItems: "stretch",
                paddingLeft: 0,
                paddingRight: 0,
                paddingVertical: 0,
              }}
            >
              <ScrollView layout={{ flex: 0, maxHeight }} contentInsetAdjustmentBehavior="never">
                <ScrollViewContent layout={{ gap: spacing.md, padding: spacing.lg }}>
                  <UpdateHeading
                    update={shown}
                    title={toast.message}
                    description={bannerDescription(shown)}
                    overlay
                  />
                  <UpdateProgress update={shown} />
                  <UpdateActions update={shown} dismiss onDetails={onDetails} />
                </ScrollViewContent>
              </ScrollView>
            </Toast.Item>
          )}
        />
        {/* Give the completion its own slot so an exiting prompt cannot move it. */}
        <Toast.Region
          toaster={completionToaster}
          placement={edge}
          layout={regionLayout}
          dismissLabel={labels.close}
          onAnnounce={announce}
          renderItem={(toast) => (
            <Toast.Item
              toast={toast}
              styles={completionStyles}
              layout={{
                flexDirection: update.direction === "rtl" ? "row-reverse" : "row",
                paddingLeft: spacing.md,
                paddingRight: spacing.md,
                paddingVertical: spacing.xs,
              }}
            >
              <Semantics accessibilityHidden>
                <Icon symbol="checkmark.circle.fill" color={colors.success} />
              </Semantics>
              <Toast.Message />
              <Toast.Dismiss />
            </Toast.Item>
          )}
        />
      </AgentScope>
    </>
  );
}
