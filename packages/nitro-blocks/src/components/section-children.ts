import { Children, Fragment, isValidElement, type ReactNode } from "react";

/** Fragments add no native container, so their rows each get a section position. */
export function sectionChildren(children: ReactNode, parentKey = ""): { child: ReactNode; key: string }[] {
  return Children.toArray(children).flatMap((child, index) => {
    const key = `${parentKey}/${isValidElement(child) ? child.key : index}`;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      return sectionChildren(child.props.children, key);
    }
    return [{ child, key }];
  });
}
