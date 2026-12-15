import {
  registerView,
  viewPropsSetters,
  type SharedViewProps,
} from "nitro-ui-renderer";
import {
  NativeSwipeActions,
  type NativeSwipeAction,
  type SwipeEdge,
} from "./NativeSwipeActions.nitro";

export type SwipeActionsHostProps = SharedViewProps & {
  label: string;
  overflowLabel: string;
  groupId: string;
  leadingActions: NativeSwipeAction[];
  trailingActions: NativeSwipeAction[];
  actionWidth: number;
  labelFontSize: number;
  fullSwipeLeading: boolean;
  fullSwipeTrailing: boolean;
  fullSwipeThreshold: number;
  closeOnScroll: boolean;
  disabled: boolean;
  reducedMotion: boolean;
  springDuration: number;
  springDampingRatio: number;
  collapseDuration: number;
  onOpenChange?: (edge: SwipeEdge, fromUser: boolean) => void;
  onAction?: (actionId: string, trigger: string, edge: SwipeEdge) => void;
  onCollapseComplete?: (actionId: string) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSwipeActions: { view: NativeSwipeActions; props: SwipeActionsHostProps };
  }
}

export const SwipeActionsHost = registerView(
  "KitSwipeActions",
  () => new NativeSwipeActions(),
  {
    ...viewPropsSetters,
    label: (view, value) => {
      view.label = value;
    },
    overflowLabel: (view, value) => {
      view.overflowLabel = value;
    },
    groupId: (view, value) => {
      view.groupId = value;
    },
    leadingActions: (view, value) => {
      view.leadingActions = value;
    },
    trailingActions: (view, value) => {
      view.trailingActions = value;
    },
    actionWidth: (view, value) => {
      view.actionWidth = value;
    },
    labelFontSize: (view, value) => {
      view.labelFontSize = value;
    },
    fullSwipeLeading: (view, value) => {
      view.fullSwipeLeading = value;
    },
    fullSwipeTrailing: (view, value) => {
      view.fullSwipeTrailing = value;
    },
    fullSwipeThreshold: (view, value) => {
      view.fullSwipeThreshold = value;
    },
    closeOnScroll: (view, value) => {
      view.closeOnScroll = value;
    },
    disabled: (view, value) => {
      view.disabled = value;
    },
    reducedMotion: (view, value) => {
      view.reducedMotion = value;
    },
    springDuration: (view, value) => {
      view.springDuration = value;
    },
    springDampingRatio: (view, value) => {
      view.springDampingRatio = value;
    },
    collapseDuration: (view, value) => {
      view.collapseDuration = value;
    },
    onOpenChange: (view, value) => {
      view.onOpenChange = value;
    },
    onAction: (view, value) => {
      view.onAction = value;
    },
    onCollapseComplete: (view, value) => {
      view.onCollapseComplete = value;
    },
  },
);
