import { type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import { AutoSkeletonHost } from "../../native/skeleton/auto-skeleton-host";
import { SkeletonIgnoreHost } from "../../native/skeleton/skeleton-ignore";
import { Semantics } from "../../native/semantics";
import { reducedMotionFor, useTheme } from "../../theme";
import { resolveAutoSkeletonChrome, type SkeletonAnimation } from "./primitive";

export type AutoSkeletonProps = Pick<SharedViewProps, "layout"> & {
  label: string;
  busyLabel?: string;
  loading?: boolean;
  /** Opacity pulse, or a highlight that stays on the bones. */
  animation?: SkeletonAnimation;
  /** True keeps the bones still. False cannot restart motion the theme reduced. */
  reducedMotion?: boolean;
  agentId?: string;
  children?: ReactNode;
};

function AutoSkeletonAgent({
  agentId,
  label,
  busyLabel,
  loading,
}: {
  agentId?: string;
  label: string;
  busyLabel?: string;
  loading: boolean;
}) {
  useAgentControl(agentId, {
    component: "AutoSkeleton",
    role: "status",
    name: label,
    value: busyLabel ?? null,
    state: { busy: loading },
    actions: {},
  });
  return null;
}

function AutoSkeletonView({
  label,
  busyLabel,
  loading = true,
  animation = "pulse",
  reducedMotion: reducedMotionOverride,
  agentId,
  layout,
  children,
}: AutoSkeletonProps) {
  const theme = useTheme();
  const themeReducedMotion = reducedMotionFor(theme, undefined);
  const chrome = resolveAutoSkeletonChrome(loading, themeReducedMotion, animation, reducedMotionOverride);
  const { tokens, scheme } = theme;
  return (
    <>
      {loading ? (
        <AutoSkeletonAgent agentId={agentId} label={label} busyLabel={busyLabel} loading={loading} />
      ) : null}
      <Semantics
        role={chrome.role}
        label={loading ? label : undefined}
        busy={chrome.busy}
        busyLabel={loading ? busyLabel : undefined}
        layout={layout}
      >
        <AutoSkeletonHost
          loading={chrome.loading}
          animating={chrome.animating}
          shimmer={chrome.shimmer}
          cycleDuration={tokens.motion.duration.shimmerCycle}
          boneColor={tokens.colors.surfaceTertiary}
          highlightColor={scheme === "dark" ? "#FFFFFF29" : "#FFFFFFB8"}
        >
          <View style={{ opacity: loading ? 0 : 1 }} isUserInteractionEnabled={chrome.interactive}>
            {children}
          </View>
        </AutoSkeletonHost>
      </Semantics>
    </>
  );
}

function Ignore({ children }: { children?: ReactNode }) {
  return <SkeletonIgnoreHost>{children}</SkeletonIgnoreHost>;
}

export const AutoSkeleton = Object.assign(AutoSkeletonView, { Ignore });
