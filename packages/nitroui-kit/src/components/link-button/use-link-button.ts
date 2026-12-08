import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Linking } from "nitro-ui-core";
import { action, noArgs, useAgentControl, type Confirmation } from "../../agent";
import type { ActionSource, Controller } from "../../core";
import { impact, type HapticStyle } from "../../native/actions/haptics";
import {
  linkAgentMetadata,
  pressLink,
  type LinkButtonActions,
  type LinkButtonState,
  type LinkOpener,
  type LinkPressHandler,
} from "./primitive";

export type LinkButtonControl = {
  /** The accessible name. Keep it the same as the visible text so Voice Control finds it. */
  label: string;
  disabled?: boolean;
  /** Links stay still by default, like links in iOS text. */
  haptic?: HapticStyle | "none";
  /** Called when opening `href` fails, e.g. no app handles its scheme. */
  onOpenError?: (error: unknown) => void;
  api?: Controller<LinkButtonActions>;
  agentId?: string;
  /** Optional public text for the agent to read. Keep private destinations and tokens out of it. */
  agentDescription?: string;
  confirm?: Confirmation;
} & (
  | { href: string; onPress?: LinkPressHandler }
  | { href?: undefined; onPress: LinkPressHandler }
);

const openURL: LinkOpener = (url) => Linking.openURL(url);

/** One controller for touch, the agent and the API. `href` opens through `Linking.openURL`. */
export function useLinkButtonControl({
  label,
  disabled = false,
  haptic = "none",
  href,
  onPress,
  onOpenError,
  api,
  agentId,
  agentDescription,
  confirm,
}: LinkButtonControl) {
  const state: LinkButtonState = { disabled };
  const current = useRef({ state, haptic, href, onPress, onOpenError });
  useLayoutEffect(() => {
    current.current = { state, haptic, href, onPress, onOpenError };
  });

  const runPress = useCallback((source: ActionSource, isTouch: boolean) => {
    const { state, haptic, ...link } = current.current;
    const status = pressLink(state, source, { ...link, open: openURL });
    if (status === "accepted" && isTouch && haptic !== "none") impact(haptic);
    return status;
  }, []);
  const controller = useMemo<LinkButtonActions>(
    () => ({ press: (source = "api") => runPress(source, false) }),
    [runPress],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const message = confirm?.message;
  const approveLabel = confirm?.approveLabel;
  const cancelLabel = confirm?.cancelLabel;
  const press = useMemo(
    () =>
      action(
        noArgs,
        (_, source) => controller.press(source),
        message !== undefined && approveLabel !== undefined && cancelLabel !== undefined
          ? { message, approveLabel, cancelLabel }
          : undefined,
      ),
    [controller, message, approveLabel, cancelLabel],
  );
  const metadata = linkAgentMetadata(href, agentDescription);
  useAgentControl(agentId, {
    component: "LinkButton",
    ...metadata,
    name: label,
    state,
    actions: { press },
  });

  const onNativePress = useCallback((isTouch: boolean) => {
    runPress("user", isTouch);
  }, [runPress]);
  return { state, role: metadata.role, controller, onNativePress };
}
