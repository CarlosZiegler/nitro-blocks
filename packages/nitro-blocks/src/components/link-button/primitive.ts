import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";

export type LinkButtonState = { disabled: boolean };
export type LinkButtonActions = { press(source?: ActionSource): ActionStatus };
export type LinkPressHandler = (details: ActionDetails) => void;
/** Opens a URL in the app that handles it. Rejects when none can. */
export type LinkOpener = (url: string) => Promise<void>;

export const linkButtonPrimitive = definePrimitive<LinkButtonState, LinkButtonActions>()({
  parts: ["root", "label", "icon"],
});

/** A destination makes it a link; without one it is a button that runs `onPress`. */
export function linkRole(href: string | undefined): "link" | "button" {
  return href === undefined ? "button" : "link";
}

/** The agent gets the role and any description the caller explicitly supplies. */
export function linkAgentMetadata(href: string | undefined, agentDescription?: string) {
  return { role: linkRole(href), text: agentDescription };
}

/** External destinations show `arrow.up.right` unless the owner says otherwise. */
export function isExternal(href: string | undefined, external: boolean | undefined): boolean {
  return external ?? (href !== undefined && /^https?:\/\//i.test(href));
}

/**
 * Runs `onPress`, then opens `href` unless the handler called `preventDefault()`. Opening never
 * throws: a failure goes to `onOpenError`.
 */
export function pressLink(
  state: LinkButtonState,
  source: ActionSource,
  {
    href,
    onPress,
    open,
    onOpenError,
  }: {
    href?: string;
    onPress?: LinkPressHandler;
    open: LinkOpener;
    onOpenError?: (error: unknown) => void;
  },
): ActionStatus {
  if (href === undefined && onPress === undefined) return activate(state.disabled, source);
  return activate(state.disabled, source, (details) => {
    onPress?.(details);
    if (details.defaultPrevented || href === undefined) return;
    openSafely(open, href).catch((error: unknown) => onOpenError?.(error));
  });
}

/** The native opener throws synchronously for a malformed URL; treat that like a rejection. */
function openSafely(open: LinkOpener, href: string): Promise<void> {
  try {
    return open(href);
  } catch (error) {
    return Promise.reject(error);
  }
}
