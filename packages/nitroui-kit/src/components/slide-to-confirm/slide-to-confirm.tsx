import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl, type Confirmation, type AgentAction } from "../../agent";
import {
  actionDetails,
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type Controller,
} from "../../core";
import { SlideConfirmHost } from "../../native/fintech/hosts";
import { announce } from "../../native/semantics";
import { notify } from "../../native/actions/haptics";
import { usePartStyles, type PartStyles } from "../../parts";
import { motionDuration, useTheme } from "../../theme";
import {
  canConfirmSlide,
  slideThreshold,
  type slideToConfirmPrimitive,
  type SlideToConfirmActions,
  type SlideToConfirmPhase,
  type SlideToConfirmState,
} from "./primitive";

export type SlideToConfirmPart = (typeof slideToConfirmPrimitive.parts)[number];
export type SlideToConfirmStyles = PartStyles<
  SlideToConfirmPart,
  "default",
  "md",
  SlideToConfirmState
>;
export interface SlideToConfirmDetails extends ActionDetails {
  readonly reason: "slide" | "activate" | "confirm";
  readonly signal: AbortSignal;
}

export interface SlideToConfirmProps extends Pick<SharedViewProps, "layout"> {
  /** Localized visible instruction and accessible name. */
  label: string;
  hint: string;
  pendingLabel: string;
  successLabel: string;
  errorLabel: string;
  /** A fraction between 0.5 and 1 that the thumb must reach when released. */
  threshold?: number;
  disabled?: boolean;
  onConfirm(details: SlideToConfirmDetails): void | boolean | Promise<void | boolean>;
  /** An agent may confirm only when the app provides a localized human approval prompt. */
  confirm?: Confirmation;
  agentId?: string;
  api?: Controller<SlideToConfirmActions>;
  styles?: SlideToConfirmStyles;
}

const defaults: SlideToConfirmStyles = {
  track: ({ tokens }) => ({
    text: { color: tokens.colors.defaultForeground },
    style: { background: tokens.colors.default },
  }),
  thumb: ({ tokens }) => ({
    text: { color: tokens.colors.accentForeground },
    style: { background: tokens.colors.accent },
  }),
};

function Root(props: SlideToConfirmProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const [{ phase, revision }, setState] = useState({
    phase: "idle" as SlideToConfirmPhase,
    revision: 0,
  });
  const current = useRef<SlideToConfirmPhase>("idle");
  const operation = useRef<AbortController | null>(null);
  const update = (next: SlideToConfirmPhase) => {
    current.current = next;
    setState((previous) => ({ phase: next, revision: previous.revision + 1 }));
  };
  useLayoutEffect(
    () => () => {
      operation.current?.abort();
      operation.current = null;
    },
    [],
  );

  const dispatch = useStableCallback(
    (source: ActionSource, reason: SlideToConfirmDetails["reason"]): ActionStatus => {
      if (!canConfirmSlide(current.current, props.disabled)) return "disabled";
      if (source === "agent" && !props.confirm) return "unavailable";
      const abort = new AbortController();
      operation.current = abort;
      update("pending");
      const details = Object.assign(actionDetails(source), { reason, signal: abort.signal });
      const finish = (success: boolean) => {
        if (operation.current !== abort) return;
        operation.current = null;
        update(success ? "success" : "error");
        if (reason === "slide") notify(success ? "success" : "error");
        announce(success ? props.successLabel : props.errorLabel);
      };
      try {
        const result = props.onConfirm(details);
        if (details.defaultPrevented) {
          abort.abort();
          operation.current = null;
          update("idle");
          void Promise.resolve(result).catch(() => undefined);
          return "refused";
        }
        void Promise.resolve(result).then(
          (value) => finish(value !== false),
          () => finish(false),
        );
      } catch {
        finish(false);
      }
      return "accepted";
    },
  );

  const onNativeConfirm = useStableCallback(
    (touch: boolean) => dispatch("user", touch ? "slide" : "activate") === "accepted",
  );
  const actions = useMemo<SlideToConfirmActions>(
    () => ({
      confirm: (source = "api") => dispatch(source, "confirm"),
      reset: () => {
        if (operation.current) return "disabled";
        update("idle");
        return "accepted";
      },
    }),
    [dispatch],
  );
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const confirmation = props.confirm;
  const agentActions = useMemo((): Record<string, AgentAction> => {
    if (!confirmation) return {};
    return { confirm: action(noArgs, (_, source) => actions.confirm(source), confirmation) };
  }, [actions, confirmation]);
  const statusLabel =
    phase === "pending"
      ? props.pendingLabel
      : phase === "success"
        ? props.successLabel
        : phase === "error"
          ? props.errorLabel
          : "";
  const disabled = !canConfirmSlide(phase, props.disabled);
  useAgentControl(props.agentId, {
    component: "SlideToConfirm",
    role: "button",
    name: props.label,
    value: statusLabel,
    state: { busy: phase === "pending", disabled },
    actions: agentActions,
  });

  const state = useMemo(() => ({ phase, disabled }), [phase, disabled]);
  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const root = style("root");
  const track = style("track");
  const thumb = style("thumb");
  const appearance = {
    label: props.label,
    hint: props.hint,
    statusLabel,
    phase,
    revision,
    disabled,
    threshold: slideThreshold(props.threshold),
    reducedMotion: theme.reducedMotion,
    duration: motionDuration(theme, "stateChange"),
    damping: tokens.motion.spring.snappy.dampingRatio,
    pressedOpacity: tokens.motion.pressedOpacity,
    foreground: style("label").text?.color ?? track.text?.color ?? tokens.colors.defaultForeground,
    track: track.style?.background ?? tokens.colors.default,
    fill: tokens.colors.accentSoft,
    thumb: thumb.style?.background ?? tokens.colors.accent,
    thumbForeground: thumb.text?.color ?? tokens.colors.accentForeground,
  };
  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      <SlideConfirmHost appearance={appearance} layout={track.layout} onConfirm={onNativeConfirm} />
    </View>
  );
}

export const SlideToConfirm = { Root };
