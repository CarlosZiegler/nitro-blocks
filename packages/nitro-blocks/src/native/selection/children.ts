import { Children, Fragment, isValidElement, type ReactNode } from "react";

export function selectionChildren(children: ReactNode): ReactNode[] {
  return (
    Children.map(children, (child) =>
      isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
        ? selectionChildren(child.props.children)
        : child,
    ) ?? []
  );
}
